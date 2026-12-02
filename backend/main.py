import asyncio
import hashlib
import hmac
import logging
import os
import secrets
import smtplib
import ssl
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path
from uuid import uuid4

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().with_name(".env"))

from fastapi import Depends, FastAPI, Header, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from auth import create_access_token, get_current_user, hash_password, verify_password
from crud import (
    as_utc,
    audit_bus,
    assign_booking_seats,
    backfill_active_hold_seats,
    backfill_booking_seats,
    booking_payload,
    cancellation_amounts,
    find_booking_by_key,
    hold_payload,
    release_expired_holds,
    seat_index_from_label,
    seat_label,
    user_out,
    utc_now,
)
from database import Base, SessionLocal, engine, get_db
from models import Booking, BookingCancellation, BookingContact, BookingPassenger, BookingSeat, Bus, Hold, HoldSeat, PasswordResetOTP, User
from schemas import (
    AuditOut,
    AuthResponse,
    BookingOut,
    BookingCancellationOut,
    BusCreate,
    BusOut,
    CancelBookingRequest,
    ConfirmRequest,
    HoldCreate,
    HoldOut,
    LoginRequest,
    ForgotPasswordRequest,
    PasswordResetComplete,
    UserCreate,
)
from seed import seed_database


logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("chalo")


def expire_in_background() -> int:
    session = SessionLocal()
    try:
        count = release_expired_holds(session)
        session.commit()
        return count
    except Exception:
        session.rollback()
        logger.exception("Background hold expiry sweep failed")
        raise
    finally:
        session.close()


async def expiry_sweeper() -> None:
    while True:
        await asyncio.sleep(15)
        try:
            expire_in_background()
        except Exception:
            # Keep the sweeper alive; failures are logged and lazy expiry remains active.
            continue


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as session:
        seed_database(session)
        backfill_booking_seats(session)
        for bus in session.scalars(select(Bus).order_by(Bus.id)).all():
            backfill_active_hold_seats(session, bus)
        session.commit()
    sweeper = asyncio.create_task(expiry_sweeper(), name="chalo-hold-expiry-sweeper")
    try:
        yield
    finally:
        sweeper.cancel()
        with suppress(asyncio.CancelledError):
            await sweeper


app = FastAPI(title="CHALO! API", version="1.0.0", lifespan=lifespan)
frontend_origins = ["http://localhost:5173"]
frontend_url = os.getenv("FRONTEND_URL")
if frontend_url:
    frontend_origins.append(frontend_url.rstrip("/"))
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if not frontend_url else frontend_origins,
    allow_credentials=bool(frontend_url),
    allow_methods=["*"],
    allow_headers=["*"],
)


def auth_response(user: User) -> dict:
    token = create_access_token(user.id)
    return {"access_token": token, "token": token, "token_type": "bearer", "user": user_out(user)}


def send_password_reset_code(email: str, otp: str, smtp_email: str, app_password: str) -> None:
    message = EmailMessage()
    message["Subject"] = "Your CHALO! password reset code"
    message["From"] = f"CHALO! Security <{smtp_email}>"
    message["To"] = email
    message.set_content(
        f"Your six-digit CHALO! password reset code is {otp}. "
        "It expires in 10 minutes. If you did not request this, you can ignore this email."
    )

    with smtplib.SMTP_SSL(
        "smtp.gmail.com",
        465,
        context=ssl.create_default_context(),
        timeout=10,
    ) as server:
        server.login(smtp_email, app_password)
        server.send_message(message)


def get_bus_or_404(session: Session, bus_id: str, *, lock: bool = False) -> Bus:
    query = select(Bus).options(joinedload(Bus.operator)).where(Bus.id == bus_id)
    if lock:
        query = query.with_for_update(of=Bus)
    bus = session.scalar(query)
    if bus is None:
        raise HTTPException(status_code=404, detail="Bus route not found")
    return bus


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/api/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, db: Session = Depends(get_db)):
    try:
        user = User(
            id=str(uuid4()),
            name=payload.name,
            email=payload.email.lower(),
            password_hash=hash_password(payload.password),
            created_at=utc_now(),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return auth_response(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists")


@app.post("/api/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return auth_response(user)


@app.post("/api/auth/forgot-password")
async def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    smtp_email = os.getenv("SMTP_EMAIL")
    app_password = os.getenv("SMTP_APP_PASSWORD")
    if not smtp_email or not app_password:
        raise HTTPException(status_code=503, detail="Email delivery service is not configured")

    email = payload.email.lower()
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    message = "If an account exists for that email, a 6-digit verification code has been sent."
    if user is None:
        return {"message": message}

    now = utc_now()
    reset_otp = db.get(PasswordResetOTP, email)
    attempts = 0
    if reset_otp is not None:
        if as_utc(reset_otp.expires_at) > now:
            attempts = reset_otp.attempts
        if attempts >= 5:
            return {"message": message}
    otp = f"{secrets.randbelow(900000) + 100000}"
    otp_hash = hashlib.sha256(otp.encode("utf-8")).hexdigest()
    if reset_otp is None:
        reset_otp = PasswordResetOTP(email=email, otp_hash=otp_hash, expires_at=now + timedelta(minutes=10), attempts=attempts)
        db.add(reset_otp)
    else:
        reset_otp.otp_hash = otp_hash
        reset_otp.expires_at = now + timedelta(minutes=10)
        reset_otp.attempts = attempts
    db.commit()

    try:
        await asyncio.to_thread(send_password_reset_code, user.email, otp, smtp_email, app_password)
    except (OSError, smtplib.SMTPException) as error:
        logger.exception("Could not send password reset code")
        raise HTTPException(
            status_code=502,
            detail="Could not send the verification code. Please try again.",
        ) from error
    return {"message": message}


@app.post("/api/auth/reset-password")
def reset_password(payload: PasswordResetComplete, db: Session = Depends(get_db)):
    email = payload.email.lower()
    reset_otp = db.scalar(
        select(PasswordResetOTP)
        .where(PasswordResetOTP.email == email)
        .with_for_update()
    )
    if reset_otp is None:
        raise HTTPException(status_code=400, detail="Invalid or expired verification code.")
    if as_utc(reset_otp.expires_at) <= utc_now():
        db.delete(reset_otp)
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid or expired verification code.")
    if reset_otp.attempts >= 5:
        raise HTTPException(status_code=400, detail="Invalid or expired verification code.")

    submitted_hash = hashlib.sha256(payload.otp.encode("utf-8")).hexdigest()
    if not hmac.compare_digest(submitted_hash, reset_otp.otp_hash):
        reset_otp.attempts += 1
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid or expired verification code.")

    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if user is None:
        db.delete(reset_otp)
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid or expired verification code.")

    user.password_hash = hash_password(payload.new_password)
    db.delete(reset_otp)
    db.commit()
    return {"message": "Password updated successfully"}


@app.post("/api/auth/demo", response_model=AuthResponse)
def demo_login(db: Session = Depends(get_db)):
    email = "demo@chalo.in"
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(
            id=str(uuid4()),
            name="CHALO Demo Operator",
            email=email,
            password_hash=hash_password("Demo@1234"),
            created_at=utc_now(),
        )
        db.add(user)
        try:
            db.commit()
            db.refresh(user)
        except IntegrityError:
            db.rollback()
            user = db.scalar(select(User).where(User.email == email))
            if user is None:
                raise
    return auth_response(user)


@app.get("/api/buses", response_model=list[BusOut])
def list_buses(db: Session = Depends(get_db)):
    release_expired_holds(db)
    buses = db.scalars(
        select(Bus).options(joinedload(Bus.operator)).order_by(Bus.departure_time, Bus.route_name)
    ).unique().all()
    sold_seats: dict[str, list[str]] = {bus.id: [] for bus in buses}
    for bus_id, seat_number in db.execute(
        select(Booking.bus_id, BookingSeat.seat_number)
        .join(Booking, Booking.id == BookingSeat.booking_id)
        .where(Booking.bus_id.in_(sold_seats), Booking.status == "CONFIRMED")
        .order_by(Booking.bus_id, BookingSeat.seat_index)
    ):
        sold_seats[bus_id].append(seat_number)
    held_seats: dict[str, list[str]] = {bus.id: [] for bus in buses}
    for bus_id, seat_number in db.execute(
        select(Hold.bus_id, HoldSeat.seat_number)
        .join(HoldSeat, HoldSeat.hold_id == Hold.id)
        .where(
            Hold.bus_id.in_(held_seats),
            Hold.status == "ACTIVE",
            Hold.expires_at > utc_now(),
        )
        .order_by(Hold.bus_id, HoldSeat.seat_index)
    ):
        held_seats[bus_id].append(seat_number)
    db.commit()
    return [
        {
            "id": bus.id,
            "operator_id": bus.operator_id,
            "operator_name": bus.operator.name,
            "route_name": bus.route_name,
            "origin": bus.origin,
            "destination": bus.destination,
            "bus_type": bus.bus_type,
            "departure_time": as_utc(bus.departure_time),
            "price_inr": bus.price_inr,
            "total_seats": bus.total_seats,
            "available_seats": bus.available_seats,
            "created_at": as_utc(bus.created_at),
            "sold_seats": sold_seats[bus.id],
            "held_seats": held_seats[bus.id],
        }
        for bus in buses
    ]


@app.get("/api/buses/{bus_id}/audit", response_model=AuditOut)
def get_bus_audit(bus_id: str, db: Session = Depends(get_db)):
    release_expired_holds(db, target_bus_id=bus_id)
    bus = get_bus_or_404(db, bus_id)
    result = audit_bus(db, bus)
    db.commit()
    return result


@app.post("/api/buses/{bus_id}/hold", response_model=HoldOut, status_code=status.HTTP_201_CREATED)
def create_hold(
    bus_id: str,
    payload: HoldCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    release_expired_holds(db, target_bus_id=bus_id)
    bus = get_bus_or_404(db, bus_id, lock=True)
    occupied = backfill_active_hold_seats(db, bus)
    if payload.seat_numbers is not None:
        if len(payload.seat_numbers) != payload.seats_count or len(set(payload.seat_numbers)) != payload.seats_count:
            raise HTTPException(status_code=422, detail="Choose a unique seat for each requested ticket")
        try:
            seat_indices = [seat_index_from_label(seat_number) for seat_number in payload.seat_numbers]
        except ValueError as error:
            raise HTTPException(status_code=422, detail="Invalid seat selection") from error
        if any(index >= bus.total_seats for index in seat_indices):
            raise HTTPException(status_code=422, detail="Selected seat is outside this bus layout")
        if any(index in occupied for index in seat_indices):
            raise HTTPException(status_code=409, detail="One or more selected seats are no longer available")
    else:
        seat_indices = [
            index for index in range(bus.total_seats) if index not in occupied
        ][: payload.seats_count]
        if len(seat_indices) != payload.seats_count:
            raise HTTPException(status_code=409, detail="Not enough seats available")
    result = db.execute(
        update(Bus)
        .where(Bus.id == bus_id, Bus.available_seats >= payload.seats_count)
        .values(available_seats=Bus.available_seats - payload.seats_count)
    )
    if result.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=409, detail="Not enough seats available")
    now = utc_now()
    hold = Hold(
        id=str(uuid4()),
        bus_id=bus.id,
        user_id=current_user.id,
        seats_count=payload.seats_count,
        status="ACTIVE",
        created_at=now,
        expires_at=now + timedelta(minutes=2),
        seat_assignments=[
            HoldSeat(seat_index=index, seat_number=seat_label(index))
            for index in seat_indices
        ],
    )
    db.add(hold)
    try:
        db.commit()
        db.refresh(hold)
        hold.bus = bus
        return hold_payload(hold)
    except Exception:
        db.rollback()
        raise


@app.get("/api/holds/me", response_model=list[HoldOut])
def my_holds(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    release_expired_holds(db)
    holds = db.scalars(
        select(Hold)
        .options(joinedload(Hold.bus), selectinload(Hold.seat_assignments))
        .where(Hold.user_id == current_user.id, Hold.status == "ACTIVE")
        .order_by(Hold.created_at.desc())
    ).unique().all()
    result = [hold_payload(hold) for hold in holds]
    db.commit()
    return result


@app.post("/api/holds/{hold_id}/confirm", response_model=BookingOut)
def confirm_hold(
    hold_id: str,
    response: Response,
    idempotency_header: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    payload: ConfirmRequest | None = None,
):
    key = idempotency_header or (payload.idempotency_key if payload else None)
    if not key:
        raise HTTPException(status_code=422, detail="Idempotency-Key header or idempotency_key body is required")
    hold = db.scalar(
        select(Hold)
        .options(joinedload(Hold.bus), selectinload(Hold.seat_assignments))
        .where(Hold.id == hold_id)
    )
    if hold is None:
        raise HTTPException(status_code=404, detail="Hold not found")
    if hold.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You do not own this hold")

    existing = find_booking_by_key(db, key, current_user.id)
    if existing is not None:
        response.status_code = status.HTTP_200_OK
        result = booking_payload(existing)
        db.rollback()
        return result
    key_owner = db.scalar(select(Booking.user_id).where(Booking.idempotency_key == key))
    if key_owner is not None and key_owner != current_user.id:
        raise HTTPException(status_code=409, detail="Idempotency key has already been used")

    release_expired_holds(db, target_bus_id=hold.bus_id)
    hold = db.scalar(
        select(Hold)
        .options(joinedload(Hold.bus), selectinload(Hold.seat_assignments))
        .where(Hold.id == hold_id)
        .with_for_update(of=Hold)
    )
    if hold.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You do not own this hold")
    existing_for_hold = db.scalar(
        select(Booking).options(joinedload(Booking.bus)).where(Booking.hold_id == hold_id)
    )
    if existing_for_hold is not None:
        if existing_for_hold.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="You do not own this hold")
        response.status_code = status.HTTP_200_OK
        result = booking_payload(existing_for_hold)
        db.commit()
        return result
    if hold.status == "EXPIRED" or as_utc(hold.expires_at) <= utc_now():
        db.commit()
        raise HTTPException(status_code=410, detail="Hold expired, seats released")
    if hold.status != "ACTIVE":
        raise HTTPException(status_code=409, detail=f"Hold is {hold.status.lower()}")

    bus = get_bus_or_404(db, hold.bus_id, lock=True)
    backfill_active_hold_seats(db, bus)
    db.flush()
    hold = db.scalar(
        select(Hold)
        .options(selectinload(Hold.seat_assignments))
        .where(Hold.id == hold_id)
    )
    passenger_details = payload.passengers if payload else None
    details_provided = bool(
        payload
        and (
            payload.contact_email is not None
            or payload.contact_mobile is not None
            or passenger_details is not None
        )
    )
    if details_provided:
        if not payload.contact_email or not payload.contact_mobile or passenger_details is None:
            raise HTTPException(status_code=422, detail="Contact email, mobile number, and passenger details are required")
        if len(passenger_details) != hold.seats_count:
            raise HTTPException(status_code=422, detail="Enter passenger details for every held seat")
        held_numbers = [seat.seat_number for seat in hold.seat_assignments]
        passenger_numbers = [passenger.seat_number for passenger in passenger_details]
        if len(set(passenger_numbers)) != len(passenger_numbers) or set(passenger_numbers) != set(held_numbers):
            raise HTTPException(status_code=422, detail="Passenger seat numbers must match the held seats")
    booking = Booking(
        id=str(uuid4()),
        hold_id=hold.id,
        bus_id=bus.id,
        user_id=current_user.id,
        seats_count=hold.seats_count,
        idempotency_key=key,
        status="CONFIRMED",
        confirmed_at=utc_now(),
    )
    held_indices = [seat.seat_index for seat in hold.seat_assignments]
    if not assign_booking_seats(db, booking, bus, requested_indices=held_indices):
        db.rollback()
        raise HTTPException(status_code=409, detail="One or more held seats are no longer available")
    if details_provided:
        booking.contact = BookingContact(
            email=str(payload.contact_email),
            mobile=payload.contact_mobile,
        )
        booking.passengers = [
            BookingPassenger(
                passenger_index=index,
                seat_number=passenger.seat_number,
                full_name=passenger.full_name,
                age=passenger.age,
                category=passenger.category,
            )
            for index, passenger in enumerate(passenger_details)
        ]
    hold.status = "CONFIRMED"
    db.add(booking)
    try:
        db.commit()
        db.refresh(booking)
        booking.bus = hold.bus
        response.status_code = status.HTTP_200_OK
        return booking_payload(booking)
    except IntegrityError:
        db.rollback()
        winning_booking = find_booking_by_key(db, key, current_user.id)
        if winning_booking is not None:
            result = booking_payload(winning_booking)
            db.rollback()
            response.status_code = status.HTTP_200_OK
            return result
        raise HTTPException(status_code=409, detail="Hold has already been confirmed")
    except Exception:
        db.rollback()
        raise


@app.post("/api/holds/{hold_id}/cancel")
def cancel_hold(
    hold_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    hold = db.scalar(select(Hold).where(Hold.id == hold_id))
    if hold is None:
        raise HTTPException(status_code=404, detail="Hold not found")
    if hold.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You do not own this hold")
    release_expired_holds(db, target_bus_id=hold.bus_id)
    bus = get_bus_or_404(db, hold.bus_id, lock=True)
    hold = db.scalar(select(Hold).where(Hold.id == hold_id).with_for_update(of=Hold))
    if hold.status != "ACTIVE":
        db.commit()
        raise HTTPException(status_code=409, detail=f"Hold is {hold.status.lower()} and cannot be cancelled")
    hold.status = "CANCELLED"
    bus.available_seats += hold.seats_count
    db.commit()
    return {"id": hold.id, "status": hold.status, "available_seats": bus.available_seats}


@app.post("/api/bookings/{booking_id}/cancel", response_model=BookingCancellationOut)
def cancel_booking(
    booking_id: str,
    payload: CancelBookingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    booking = db.scalar(
        select(Booking)
        .options(
            joinedload(Booking.bus),
            selectinload(Booking.seat_assignments),
            joinedload(Booking.contact),
            selectinload(Booking.passengers),
        )
        .where(Booking.id == booking_id)
    )
    if booking is None:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You do not own this booking")
    release_expired_holds(db, target_bus_id=booking.bus_id)
    bus = get_bus_or_404(db, booking.bus_id, lock=True)
    booking = db.scalar(
        select(Booking)
        .options(
            joinedload(Booking.bus),
            selectinload(Booking.seat_assignments),
            joinedload(Booking.contact),
            selectinload(Booking.passengers),
        )
        .where(Booking.id == booking_id)
        .with_for_update(of=Booking)
    )
    if booking.status != "CONFIRMED":
        db.commit()
        raise HTTPException(status_code=409, detail=f"Booking is {booking.status.lower()} and cannot be cancelled")
    fare_paid, cancellation_fee, refund_amount = cancellation_amounts(booking)
    cancelled_at = utc_now()
    booking.status = "CANCELLED"
    cancellation = BookingCancellation(
        booking_id=booking.id,
        reason=payload.reason,
        fare_paid=fare_paid,
        cancellation_fee=cancellation_fee,
        refund_amount=refund_amount,
        cancelled_at=cancelled_at,
    )
    booking.cancellation = cancellation
    bus.available_seats += booking.seats_count
    db.add(cancellation)
    db.commit()
    return {
        "id": booking.id,
        "status": booking.status,
        "available_seats": bus.available_seats,
        "seat_numbers": [seat.seat_number for seat in booking.seat_assignments],
        "fare_paid": fare_paid,
        "cancellation_fee": cancellation_fee,
        "refund_amount": refund_amount,
        "reason": cancellation.reason,
        "cancelled_at": as_utc(cancelled_at),
    }


@app.get("/api/bookings/me", response_model=list[BookingOut])
def my_bookings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    release_expired_holds(db)
    bookings = db.scalars(
        select(Booking)
        .options(
            joinedload(Booking.bus),
            selectinload(Booking.seat_assignments),
            joinedload(Booking.cancellation),
            joinedload(Booking.contact),
            selectinload(Booking.passengers),
        )
        .where(Booking.user_id == current_user.id)
        .order_by(Booking.confirmed_at.desc())
    ).unique().all()
    result = [booking_payload(booking) for booking in bookings]
    db.commit()
    return result


@app.post("/api/buses", response_model=BusOut, status_code=status.HTTP_201_CREATED)
def create_bus(
    payload: BusCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    release_expired_holds(db)
    departure = payload.departure_time
    if departure.tzinfo is None:
        departure = departure.replace(tzinfo=timezone.utc)
    bus = Bus(
        id=str(uuid4()),
        operator_id=current_user.id,
        route_name=payload.route_name,
        origin=payload.origin,
        destination=payload.destination,
        bus_type=payload.bus_type,
        departure_time=departure,
        price_inr=payload.price_inr,
        total_seats=payload.total_seats,
        available_seats=payload.total_seats,
        created_at=utc_now(),
    )
    db.add(bus)
    db.commit()
    return {
        "id": bus.id,
        "operator_id": bus.operator_id,
        "operator_name": current_user.name,
        "route_name": bus.route_name,
        "origin": bus.origin,
        "destination": bus.destination,
        "bus_type": bus.bus_type,
        "departure_time": as_utc(bus.departure_time),
        "price_inr": bus.price_inr,
        "total_seats": bus.total_seats,
        "available_seats": bus.available_seats,
        "created_at": as_utc(bus.created_at),
    }


