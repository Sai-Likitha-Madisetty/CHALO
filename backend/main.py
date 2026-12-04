import asyncio
import hashlib
import hmac
import logging
import os
import re
import secrets
import smtplib
import ssl
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from email.message import EmailMessage
from pathlib import Path
from uuid import uuid4

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().with_name(".env"))

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, inspect, select, text, update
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
    ensure_bus_seats,
    find_booking_by_key,
    hold_payload,
    OPERATOR_CANCELLATION_REASON,
    reconcile_bus_inventory,
    release_expired_holds,
    ride_feedback_payload,
    seat_index_from_label,
    seat_label,
    user_out,
    utc_now,
)
from database import Base, SessionLocal, engine, get_db
from models import Booking, BookingCancellation, BookingContact, BookingPassenger, BookingSeat, Bus, Hold, HoldSeat, PasswordResetOTP, RideFeedback, User
from schemas import (
    AuditOut,
    AssistantAnswerOut,
    AssistantAskRequest,
    AuthResponse,
    BookingOut,
    BookingCancellationOut,
    BusCreate,
    BusOut,
    BusUpdate,
    ManifestSeatOut,
    OperatorBusOut,
    CancelBookingRequest,
    ConfirmRequest,
    HoldCreate,
    HoldOut,
    LoginRequest,
    ForgotPasswordRequest,
    PasswordResetComplete,
    RideFeedbackOut,
    RideFeedbackRequest,
    UserCreate,
    UserOut,
)
from seed import seed_database


logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("chalo")
INDIA_TIMEZONE = timezone(timedelta(hours=5, minutes=30), name="IST")

CHALO_ASSISTANT_SYSTEM_PROMPT = """You are CHALO!'s friendly bus-booking support assistant.
Answer only using these product rules. Do not invent routes, booking status, policies,
refund timelines, or payment actions. If the question is outside these rules, say so
briefly and direct the user to the relevant passenger or Operator Studio workflow.

Rules:
- A passenger seat hold lasts 2 minutes. G2 automatically expires holds and releases
  their seats. A booking is created only after the passenger confirms.
- STUDENT10 gives 10% off after verification with an email ending in .edu, .ac.in,
  .edu.in, or .res.in, or with a college name, valid student roll/ID, graduation year
  (2025-2030), and enrollment confirmation in the promo/checkout verification section.
  FIRSTCHALO gives up to ₹150 off; WEEKEND20 gives 15% off up to ₹200.
- Passengers can cancel confirmed tickets from My Bookings. The standard passenger
  cancellation fee is 10% of the fare. If an operator cancels a trip, active holds and
  confirmed tickets are cancelled and the full fare refund amount is recorded.
- Operators register with the Bus Operator role, then use Operator Studio to add buses
  with a fixed seat capacity, view passenger manifests, edit fares/schedules, and cancel
  trips. Reinstating a trip does not reinstate cancelled bookings.
- Sleeper buses have horizontal lower/upper berths; Semi-Sleeper buses have reclining
  seats; Seater buses have upright seats.
"""


FAQ_TOPIC_SUGGESTIONS = [
    "How do 2-minute seat holds work?",
    "How do I verify for STUDENT10?",
    "What happens if a passenger or operator cancels a trip?",
    "What are Sleeper, Semi-Sleeper, and Seater layouts?",
    "How do I list buses, view manifests, and edit fares in Operator Studio?",
]

FAQ_FALLBACK_ANSWER = (
    "I can help with 2-minute seat holds and TTL expiry; student verification and promo "
    "codes; passenger and operator cancellations/refunds; Sleeper, Semi-Sleeper, and "
    "Seater layouts; and Operator Studio bus listings, manifests, and fares. Try one of "
    "the topic questions below, or ask in your own words."
)


def normalize_faq_query(message: str) -> set[str]:
    aliases = {
        "stduent": "student",
        "studnt": "student",
        "students": "student",
        "verified": "verify",
        "verification": "verify",
        "verifications": "verify",
        "verif": "verify",
        "verifies": "verify",
        "verifying": "verify",
        "holds": "hold",
        "holding": "hold",
        "expires": "expire",
        "expired": "expire",
        "expiry": "expire",
        "expiration": "expire",
        "canceled": "cancel",
        "cancelled": "cancel",
        "cancellation": "cancel",
        "cancellations": "cancel",
        "cancelling": "cancel",
        "canceling": "cancel",
        "refunds": "refund",
        "buses": "bus",
        "seats": "seat",
        "manifests": "manifest",
        "listing": "list",
        "listings": "list",
        "listed": "list",
        "fares": "fare",
        "minutes": "minute",
    }
    tokens = re.findall(r"[a-z0-9]+", message.casefold())
    normalized = {aliases.get(token, token) for token in tokens}
    if "semi" in normalized and "sleeper" in normalized:
        normalized.add("semi-sleeper")
    return normalized


def builtin_chalo_faq_answer(message: str, role: str) -> str | None:
    query = normalize_faq_query(message)

    if query.intersection({"student", "verify", "student10", "college", "id", "pass", "discount", "promo"}):
        return (
            "Student Pass (STUDENT10) gives 10% off after verification. An academic email "
            "ending in .edu, .ac.in, .edu.in, or .res.in auto-verifies eligibility. "
            "Otherwise, in the promo/checkout verification section, enter your College "
            "Name, a valid alphanumeric Student Roll / ID (6–15 characters containing "
            "letters and digits, for example 23A91A0501), and Graduation Year (2025–2030), "
            "then check the confirmation box before applying STUDENT10."
        )
    if query.intersection({"hold", "timer", "minute", "min", "ttl", "expire", "reserve", "lock"}):
        return (
            "A seat hold lasts 2 minutes. The countdown is shown during checkout; if it "
            "expires, G2 automatically releases the seats and you can select them again. "
            "Your booking is created only when you confirm."
        )
    if "operator" in query and query.intersection({"cancel", "refund"}):
        return (
            "If an operator cancels a trip, CHALO! cancels its active holds and confirmed "
            "passenger tickets, records a full-fare refund amount, and marks the bus "
            "unavailable for new bookings. Cancelled bookings stay in My Bookings under "
            "Cancelled."
        )
    if query.intersection({"sleeper", "semi-sleeper", "seater", "seat", "berth", "recline"}):
        return (
            "Sleeper buses show horizontal berths separated into Lower and Upper Decks. "
            "Semi-Sleeper buses use reclining seats, while Seater buses use upright "
            "individual seats."
        )
    if (
        (role == "operator" or "operator" in query)
        and query.intersection({"operator", "bus", "manifest", "list", "add", "studio", "fare", "capacity", "register", "signup", "sign", "edit"})
    ) or query.intersection({"manifest", "list"}):
        return (
            "In Operator Studio, register or sign in with the Bus Operator role. Use Add "
            "New Bus to list a route and choose its fixed seat capacity; use View Manifest "
            "for passenger and seat details, and Edit to update fares or schedules. Cancel "
            "Trip releases active holds and cancels confirmed passenger bookings with a "
            "full-fare refund amount recorded."
        )
    if query.intersection({"firstchalo", "weekend20", "promo", "coupon", "discount", "offer", "offers"}):
        return (
            "Available general offers are FIRSTCHALO (up to ₹150 off) and WEEKEND20 "
            "(15% off up to ₹200). STUDENT10 gives 10% off after student verification."
        )
    if query.intersection({"cancel", "refund"}):
        return (
            "To cancel a ticket, open My Bookings, choose Confirmed tickets, and select "
            "Cancel ticket. The standard passenger cancellation fee is 10% of the fare. "
            "If the operator cancels the trip, the full-fare refund amount is recorded."
        )
    if query.intersection({"confirm", "confirmation", "booking", "booked", "book", "ticket"}):
        return (
            "Choose available seats, complete the passenger and contact details, then "
            "review and confirm the booking. Confirmed tickets appear in My Bookings."
        )
    if role == "operator" and query.intersection({"bus", "manifest", "list", "fare", "capacity", "operator"}):
        return (
            "In Operator Studio, register or sign in with the Bus Operator role. Use Add "
            "New Bus to list a route and choose its fixed seat capacity; use View Manifest "
            "for passenger and seat details, and Edit to update fares or schedules."
        )
    return None


async def gemini_chalo_answer(message: str, role: str) -> str | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            response = await client.post(
                "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
                params={"key": api_key},
                json={
                    "systemInstruction": {
                        "parts": [{"text": CHALO_ASSISTANT_SYSTEM_PROMPT}],
                    },
                    "contents": [{
                        "role": "user",
                        "parts": [{"text": f"User role: {role}\nQuestion: {message}"}],
                    }],
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": 320},
                },
            )
            response.raise_for_status()
            result = response.json()
    except (httpx.HTTPError, ValueError) as error:
        logger.warning(
            "Gemini support request failed; using built-in FAQ (%s)",
            type(error).__name__,
        )
        return None

    if not isinstance(result, dict):
        return None
    candidates = result.get("candidates")
    if not isinstance(candidates, list) or not candidates or not isinstance(candidates[0], dict):
        return None
    content = candidates[0].get("content")
    parts = content.get("parts") if isinstance(content, dict) else None
    if not isinstance(parts, list):
        return None
    answer_parts = [
        part["text"].strip()
        for part in parts
        if isinstance(part, dict) and isinstance(part.get("text"), str) and part["text"].strip()
    ]
    return "\n".join(answer_parts) or None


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


def migrate_existing_schema() -> None:
    datetime_type = "DATETIME" if engine.dialect.name == "sqlite" else "TIMESTAMP WITH TIME ZONE"
    additions = {
        "users": {
            "role": "VARCHAR(16) NOT NULL DEFAULT 'customer'",
            "company_name": "VARCHAR(180)",
            "student_verified": "BOOLEAN NOT NULL DEFAULT FALSE",
            "student_verified_at": datetime_type,
            "student_verification_type": "VARCHAR(24)",
            "student_verification_hash": "VARCHAR(64)",
        },
        "buses": {
            "arrival_time": datetime_type,
            "bus_number": "VARCHAR(20)",
            "operator_name": "VARCHAR(180)",
            "status": "VARCHAR(16) NOT NULL DEFAULT 'scheduled'",
        },
        "bookings": {
            "fare_per_seat": "FLOAT",
        },
    }
    with engine.begin() as connection:
        inspector = inspect(connection)
        for table_name, columns in additions.items():
            if not inspector.has_table(table_name):
                continue
            existing_columns = {column["name"] for column in inspector.get_columns(table_name)}
            for column_name, definition in columns.items():
                if column_name not in existing_columns:
                    connection.execute(text(
                        f"ALTER TABLE {table_name} ADD COLUMN {column_name} {definition}"
                    ))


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
    migrate_existing_schema()
    with SessionLocal() as session:
        seed_database(session)
        release_expired_holds(session)
        backfill_booking_seats(session)
        buses = session.scalars(select(Bus).order_by(Bus.id).with_for_update()).all()
        for bus in buses:
            ensure_bus_seats(session, bus)
            backfill_active_hold_seats(session, bus)
            reconcile_bus_inventory(session, bus)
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


@app.post("/assistant/ask", response_model=AssistantAnswerOut)
@app.post("/api/assistant/ask", response_model=AssistantAnswerOut)
async def assistant_ask(payload: AssistantAskRequest):
    answer = builtin_chalo_faq_answer(payload.message, payload.role)
    if answer:
        return {"answer": answer, "engine": "faq"}
    answer = await gemini_chalo_answer(payload.message, payload.role)
    if answer:
        return {"answer": answer, "engine": "gemini"}
    return {
        "answer": FAQ_FALLBACK_ANSWER,
        "engine": "faq",
        "suggestions": FAQ_TOPIC_SUGGESTIONS,
    }


def auth_response(user: User) -> dict:
    token = create_access_token(user.id)
    return {"access_token": token, "token": token, "token_type": "bearer", "user": user_out(user)}


def academic_email_address(email: str | None) -> str | None:
    normalized = str(email or "").strip().lower()
    if "@" not in normalized:
        return None
    domain = normalized.rsplit("@", 1)[1]
    generic_domains = {
        "gmail.com",
        "googlemail.com",
        "yahoo.com",
        "yahoo.co.in",
        "outlook.com",
        "outlook.live.com",
        "hotmail.com",
        "hotmail.co.uk",
    }
    if domain in generic_domains:
        return None
    if domain.endswith((".edu", ".ac.in", ".edu.in", ".res.in")):
        return normalized
    return None


def valid_college_name(name: str | None) -> bool:
    normalized = (name or "").strip()
    if not re.fullmatch(r"[A-Za-z][A-Za-z .&'()-]{2,179}", normalized):
        return False
    letters = [character for character in normalized if character.isalpha()]
    return len(letters) >= 4 and any(character.lower() in "aeiou" for character in letters)


def valid_student_id(student_id: str | None) -> bool:
    normalized = (student_id or "").strip()
    return bool(
        re.fullmatch(r"[A-Za-z0-9]{6,15}", normalized)
        and re.search(r"[A-Za-z]", normalized)
        and re.search(r"[0-9]", normalized)
    )


def student_verification_hash(user_id: str, verification_type: str, identifier: str) -> str:
    value = f"{user_id}:{verification_type}:{identifier.strip().casefold()}"
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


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


def bus_operator_name(bus: Bus) -> str:
    if bus.operator_name:
        return bus.operator_name
    if bus.operator:
        return bus.operator.company_name or bus.operator.name
    return "Independent operator"


def require_operator_account(user: User) -> None:
    if user.role != "operator":
        raise HTTPException(
            status_code=403,
            detail="Only registered bus operators can access the Operator Portal",
        )


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/auth/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
@app.post("/api/auth/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
@app.post("/api/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, db: Session = Depends(get_db)):
    try:
        user = User(
            id=str(uuid4()),
            name=payload.name,
            email=payload.email.lower(),
            password_hash=hash_password(payload.password),
            role=payload.role,
            company_name=payload.company_name if payload.role == "operator" else None,
            created_at=utc_now(),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return auth_response(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists")


@app.post("/auth/login", response_model=AuthResponse)
@app.post("/api/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return auth_response(user)


@app.get("/auth/me", response_model=UserOut)
@app.get("/api/auth/me", response_model=UserOut)
def auth_me(current_user: User = Depends(get_current_user)):
    return user_out(current_user)


@app.post("/auth/student-verification/reset", response_model=UserOut)
@app.post("/api/auth/student-verification/reset", response_model=UserOut)
def reset_student_verification(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_user.student_verified = False
    current_user.student_verified_at = None
    current_user.student_verification_type = None
    current_user.student_verification_hash = None
    db.commit()
    db.refresh(current_user)
    return user_out(current_user)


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
            role="operator",
            company_name="CHALO Demo Travels",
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
    now = utc_now()
    buses = db.scalars(
        select(Bus)
        .options(joinedload(Bus.operator))
        .where(Bus.status == "scheduled")
        .order_by(Bus.departure_time, Bus.route_name)
    ).unique().all()
    buses = [bus for bus in buses if as_utc(bus.departure_time) > now]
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
            "operator_name": bus_operator_name(bus),
            "bus_number": bus.bus_number,
            "route_name": bus.route_name,
            "origin": bus.origin,
            "destination": bus.destination,
            "bus_type": bus.bus_type,
            "departure_time": as_utc(bus.departure_time),
            "arrival_time": as_utc(bus.arrival_time) if bus.arrival_time else None,
            "status": bus.status,
            "price_inr": bus.price_inr,
            "total_seats": bus.total_seats,
            "available_seats": bus.available_seats,
            "created_at": as_utc(bus.created_at),
            "sold_seats": sold_seats[bus.id],
            "held_seats": held_seats[bus.id],
        }
        for bus in buses
    ]


@app.post("/operator/buses", response_model=BusOut, status_code=status.HTTP_201_CREATED)
@app.post("/api/operator/buses", response_model=BusOut, status_code=status.HTTP_201_CREATED)
def create_operator_bus(
    payload: BusCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "operator":
        raise HTTPException(status_code=403, detail="Only operator accounts can list buses")
    return create_bus(payload, db, current_user)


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
    if bus.status == "cancelled":
        raise HTTPException(status_code=409, detail="This trip has been cancelled")
    if as_utc(bus.departure_time) <= utc_now():
        raise HTTPException(
            status_code=400,
            detail="Cannot book a bus whose departure time has already passed",
        )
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
    if bus.status == "cancelled":
        raise HTTPException(status_code=409, detail="This trip has been cancelled")
    if as_utc(bus.departure_time) <= utc_now():
        hold.status = "EXPIRED"
        db.execute(
            update(Bus)
            .where(Bus.id == bus.id)
            .values(available_seats=Bus.available_seats + hold.seats_count)
        )
        db.commit()
        raise HTTPException(
            status_code=400,
            detail="Cannot book a bus whose departure time has already passed",
        )
    if payload and payload.promo_code == "WEEKEND20":
        # WEEKEND20 follows the bus departure date in IST, not the checkout date.
        departure_in_india = as_utc(bus.departure_time).astimezone(INDIA_TIMEZONE)
        if departure_in_india.weekday() not in {5, 6}:
            raise HTTPException(
                status_code=422,
                detail="WEEKEND20 is only valid for trips departing Saturday or Sunday in India Standard Time.",
            )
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
    if payload and payload.promo_code == "FIRSTCHALO":
        db.scalar(select(User.id).where(User.id == current_user.id).with_for_update())
        confirmed_bookings = db.scalar(
            select(func.count(Booking.id)).where(
                Booking.user_id == current_user.id,
                Booking.status == "CONFIRMED",
            )
        ) or 0
        if confirmed_bookings:
            raise HTTPException(
                status_code=422,
                detail="FIRSTCHALO is valid only on your first confirmed ride.",
            )
    if payload and payload.promo_code == "STUDENT10":
        academic_email = next(
            (
                address
                for address in (
                    academic_email_address(current_user.email),
                    academic_email_address(payload.contact_email),
                )
                if address
            ),
            None,
        )
        inline_verification = bool(
            valid_college_name(payload.student_college_name)
            and valid_student_id(payload.student_id)
            and payload.student_graduation_year
            and payload.student_enrollment_confirmed
        )
        has_saved_verification = bool(
            current_user.student_verified
            and current_user.student_verification_type
            and current_user.student_verification_hash
        )
        if not has_saved_verification and not academic_email and not inline_verification:
            raise HTTPException(
                status_code=422,
                detail=(
                    "STUDENT10 requires an academic email (.edu, .ac.in, .edu.in, or .res.in) "
                    "or a valid college name, student ID, graduation year (2025-2030), and confirmation."
                ),
            )
        if not has_saved_verification:
            if academic_email:
                verification_type = "academic_email"
                identifier = academic_email
            elif inline_verification and payload.student_id:
                verification_type = "college_id"
                identifier = payload.student_id
            else:
                raise HTTPException(
                    status_code=422,
                    detail="STUDENT10 verification details are incomplete.",
                )
            current_user.student_verified = True
            current_user.student_verified_at = utc_now()
            current_user.student_verification_type = verification_type
            current_user.student_verification_hash = student_verification_hash(
                current_user.id,
                verification_type,
                identifier,
            )
    fare_per_seat = bus.price_inr
    if payload and payload.promo_code == "STUDENT10":
        fare_per_seat = float(
            (Decimal(str(bus.price_inr)) * Decimal("0.90")).quantize(
                Decimal("0.01"),
                rounding=ROUND_HALF_UP,
            )
        )
    elif payload and payload.promo_code in {"FIRSTCHALO", "WEEKEND20"}:
        base_fare = Decimal(str(bus.price_inr)) * hold.seats_count
        if payload.promo_code == "FIRSTCHALO":
            discount = min(base_fare, Decimal("150.00"))
        else:
            percentage_discount = (base_fare * Decimal("0.15")).quantize(
                Decimal("0.01"),
                rounding=ROUND_HALF_UP,
            )
            discount = min(percentage_discount, Decimal("200.00"))
        fare_per_seat = float((base_fare - discount) / hold.seats_count)
    booking = Booking(
        id=str(uuid4()),
        hold_id=hold.id,
        bus_id=bus.id,
        user_id=current_user.id,
        seats_count=hold.seats_count,
        fare_per_seat=fare_per_seat,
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
    if as_utc(bus.departure_time) <= utc_now():
        raise HTTPException(
            status_code=400,
            detail="Cannot cancel a ticket after the bus departure time has passed",
        )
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
@app.get("/bookings", response_model=list[BookingOut])
@app.get("/my-bookings", response_model=list[BookingOut])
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
            joinedload(Booking.feedback),
            joinedload(Booking.contact),
            selectinload(Booking.passengers),
        )
        .where(Booking.user_id == current_user.id)
        .order_by(Booking.confirmed_at.desc())
    ).unique().all()
    result = [booking_payload(booking) for booking in bookings]
    db.commit()
    return result


@app.post("/bookings/{booking_id}/feedback", response_model=RideFeedbackOut, status_code=status.HTTP_201_CREATED)
@app.post("/api/bookings/{booking_id}/feedback", response_model=RideFeedbackOut, status_code=status.HTTP_201_CREATED)
def submit_ride_feedback(
    booking_id: str,
    payload: RideFeedbackRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    booking = db.scalar(
        select(Booking)
        .options(joinedload(Booking.feedback))
        .where(Booking.id == booking_id)
    )
    if booking is None:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You do not own this booking")
    if booking.status != "CONFIRMED":
        raise HTTPException(status_code=409, detail="Feedback is available only for confirmed bookings")
    if booking.feedback is not None:
        raise HTTPException(status_code=409, detail="Feedback has already been submitted for this booking")
    if payload.took_ride and payload.rating is None:
        raise HTTPException(status_code=422, detail="A star rating is required when you took the ride")
    if not payload.took_ride and payload.rating is not None:
        raise HTTPException(status_code=422, detail="A star rating is not allowed when you did not take the ride")

    feedback = RideFeedback(
        booking_id=booking.id,
        bus_id=booking.bus_id,
        user_id=booking.user_id,
        took_ride=payload.took_ride,
        rating=payload.rating,
        highlights=", ".join(dict.fromkeys(payload.highlights or [])) or None,
        no_show_reason=payload.no_show_reason,
        comment=payload.comment,
        created_at=utc_now(),
    )
    db.add(feedback)
    try:
        db.commit()
        db.refresh(feedback)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Feedback has already been submitted for this booking")
    return ride_feedback_payload(feedback)


@app.post("/api/buses", response_model=BusOut, status_code=status.HTTP_201_CREATED)
def create_bus(
    payload: BusCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_operator_account(current_user)
    release_expired_holds(db)
    departure = payload.departure_time
    if departure.tzinfo is None:
        departure = departure.replace(tzinfo=timezone.utc)
    arrival = payload.arrival_time
    if arrival is not None and arrival.tzinfo is None:
        arrival = arrival.replace(tzinfo=timezone.utc)
    if arrival is not None and as_utc(arrival) <= as_utc(departure):
        raise HTTPException(status_code=422, detail="Arrival time must be after departure time")
    bus = Bus(
        id=str(uuid4()),
        operator_id=current_user.id,
        route_name=payload.route_name,
        origin=payload.origin,
        destination=payload.destination,
        bus_type=payload.bus_type,
        departure_time=departure,
        arrival_time=arrival,
        bus_number=payload.bus_number,
        operator_name=payload.operator_name or current_user.company_name or current_user.name,
        status="scheduled",
        price_inr=payload.price_inr,
        total_seats=payload.total_seats,
        available_seats=payload.total_seats,
        created_at=utc_now(),
    )
    db.add(bus)
    db.flush()
    ensure_bus_seats(db, bus)
    db.commit()
    return {
        "id": bus.id,
        "operator_id": bus.operator_id,
        "operator_name": bus_operator_name(bus),
        "bus_number": bus.bus_number,
        "route_name": bus.route_name,
        "origin": bus.origin,
        "destination": bus.destination,
        "bus_type": bus.bus_type,
        "departure_time": as_utc(bus.departure_time),
        "arrival_time": as_utc(bus.arrival_time) if bus.arrival_time else None,
        "status": bus.status,
        "price_inr": bus.price_inr,
        "total_seats": bus.total_seats,
        "available_seats": bus.available_seats,
        "created_at": as_utc(bus.created_at),
    }


def operator_bus_payload(db: Session, bus: Bus, operator: User) -> dict:
    now = utc_now()
    booked_seats = int(db.scalar(
        select(func.coalesce(func.sum(Booking.seats_count), 0)).where(
            Booking.bus_id == bus.id,
            Booking.status == "CONFIRMED",
        )
    ) or 0)
    held_seats = int(db.scalar(
        select(func.coalesce(func.sum(Hold.seats_count), 0)).where(
            Hold.bus_id == bus.id,
            Hold.status == "ACTIVE",
            Hold.expires_at > now,
        )
    ) or 0)
    confirmed_bookings = int(db.scalar(
        select(func.count(Booking.id)).where(
            Booking.bus_id == bus.id,
            Booking.status == "CONFIRMED",
        )
    ) or 0)
    revenue = float(db.scalar(
        select(func.coalesce(
            func.sum(func.coalesce(Booking.fare_per_seat, bus.price_inr) * Booking.seats_count),
            0,
        )).where(Booking.bus_id == bus.id, Booking.status == "CONFIRMED")
    ) or 0)
    feedback_count = int(db.scalar(
        select(func.count(RideFeedback.booking_id)).where(RideFeedback.bus_id == bus.id)
    ) or 0)
    average_rating = db.scalar(
        select(func.avg(RideFeedback.rating)).where(
            RideFeedback.bus_id == bus.id,
            RideFeedback.rating.is_not(None),
        )
    )
    sold_seats = list(db.scalars(
        select(BookingSeat.seat_number)
        .join(Booking, Booking.id == BookingSeat.booking_id)
        .where(Booking.bus_id == bus.id, Booking.status == "CONFIRMED")
        .order_by(BookingSeat.seat_index)
    ))
    held_seat_numbers = list(db.scalars(
        select(HoldSeat.seat_number)
        .join(Hold, Hold.id == HoldSeat.hold_id)
        .where(Hold.bus_id == bus.id, Hold.status == "ACTIVE", Hold.expires_at > now)
        .order_by(HoldSeat.seat_index)
    ))
    return {
        "id": bus.id,
        "operator_id": bus.operator_id,
        "operator_name": bus_operator_name(bus) if bus.operator else (bus.operator_name or operator.company_name or operator.name),
        "bus_number": bus.bus_number,
        "route_name": bus.route_name,
        "origin": bus.origin,
        "destination": bus.destination,
        "bus_type": bus.bus_type,
        "departure_time": as_utc(bus.departure_time),
        "arrival_time": as_utc(bus.arrival_time) if bus.arrival_time else None,
        "status": bus.status,
        "price_inr": bus.price_inr,
        "total_seats": bus.total_seats,
        "available_seats": bus.available_seats,
        "created_at": as_utc(bus.created_at),
        "sold_seats": sold_seats,
        "held_seats": held_seats,
        "held_seat_numbers": held_seat_numbers,
        "booked_seats": booked_seats,
        "confirmed_bookings": confirmed_bookings,
        "revenue": revenue,
        "average_rating": round(float(average_rating), 2) if average_rating is not None else None,
        "feedback_count": feedback_count,
    }


@app.get("/operator/buses", response_model=list[OperatorBusOut])
@app.get("/api/operator/buses", response_model=list[OperatorBusOut])
def operator_buses(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_operator_account(current_user)
    release_expired_holds(db)
    buses = db.scalars(
        select(Bus)
        .options(joinedload(Bus.operator))
        .where(Bus.operator_id == current_user.id)
        .order_by(Bus.departure_time, Bus.route_name)
    ).unique().all()
    result = [operator_bus_payload(db, bus, current_user) for bus in buses]
    db.commit()
    return result


@app.get("/operator/buses/{bus_id}/bookings")
@app.get("/api/operator/buses/{bus_id}/bookings")
def operator_bus_manifest(
    bus_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_operator_account(current_user)
    release_expired_holds(db, target_bus_id=bus_id)
    bus = get_bus_or_404(db, bus_id)
    if bus.operator_id != current_user.id:
        raise HTTPException(status_code=403, detail="You do not own this bus")

    booked_by_seat: dict[int, dict] = {}
    bookings = db.scalars(
        select(Booking)
        .options(
            joinedload(Booking.user),
            joinedload(Booking.contact),
            selectinload(Booking.passengers),
            selectinload(Booking.seat_assignments),
        )
        .where(Booking.bus_id == bus.id, Booking.status == "CONFIRMED")
        .order_by(Booking.confirmed_at)
    ).unique().all()
    for booking in bookings:
        passengers = {passenger.seat_number: passenger for passenger in booking.passengers}
        for seat in booking.seat_assignments:
            passenger = passengers.get(seat.seat_number)
            booked_by_seat[seat.seat_index] = {
                "seat_number": seat.seat_number,
                "status": "booked",
                "passenger_name": passenger.full_name if passenger else booking.user.name,
                "passenger_email": booking.contact.email if booking.contact else booking.user.email,
                "booking_reference": booking.id,
            }

    held_by_seat: dict[int, dict] = {}
    holds = db.scalars(
        select(Hold)
        .options(joinedload(Hold.user), selectinload(Hold.seat_assignments))
        .where(
            Hold.bus_id == bus.id,
            Hold.status == "ACTIVE",
            Hold.expires_at > utc_now(),
        )
    ).unique().all()
    for hold in holds:
        for seat in hold.seat_assignments:
            held_by_seat[seat.seat_index] = {
                "seat_number": seat.seat_number,
                "status": "held",
                "passenger_name": hold.user.name,
                "passenger_email": hold.user.email,
                "hold_reference": hold.id,
                "hold_expires_at": as_utc(hold.expires_at),
            }

    seats = [
        booked_by_seat.get(index) or held_by_seat.get(index) or {
            "seat_number": seat_label(index),
            "status": "available",
        }
        for index in range(bus.total_seats)
    ]
    db.commit()
    return {
        "bus": {
            "id": bus.id,
            "bus_number": bus.bus_number,
            "operator_name": bus_operator_name(bus),
            "route_name": bus.route_name,
            "origin": bus.origin,
            "destination": bus.destination,
            "status": bus.status,
        },
        "seats": [ManifestSeatOut.model_validate(seat).model_dump(mode="json") for seat in seats],
        "bookings": [
            {
                "id": booking.id,
                "reference": booking.id[:8].upper(),
                "status": booking.status,
                "passenger_names": [passenger.full_name for passenger in booking.passengers],
                "email": booking.contact.email if booking.contact else booking.user.email,
                "seat_numbers": [seat.seat_number for seat in booking.seat_assignments],
                "confirmed_at": as_utc(booking.confirmed_at),
            }
            for booking in bookings
        ],
        "holds": [
            {
                "id": hold.id,
                "passenger_name": hold.user.name,
                "email": hold.user.email,
                "seat_numbers": [seat.seat_number for seat in hold.seat_assignments],
                "expires_at": as_utc(hold.expires_at),
            }
            for hold in holds
        ],
    }


@app.patch("/operator/buses/{bus_id}", response_model=BusOut)
@app.patch("/api/operator/buses/{bus_id}", response_model=BusOut)
def update_operator_bus(
    bus_id: str,
    payload: BusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_operator_account(current_user)
    release_expired_holds(db, target_bus_id=bus_id)
    bus = get_bus_or_404(db, bus_id, lock=True)
    if bus.operator_id != current_user.id:
        raise HTTPException(status_code=403, detail="You do not own this bus")

    for field, value in payload.model_dump(exclude_unset=True).items():
        if field in {"departure_time", "arrival_time"} and value is not None and value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        setattr(bus, field, value)
    if bus.arrival_time and as_utc(bus.arrival_time) <= as_utc(bus.departure_time):
        raise HTTPException(status_code=422, detail="Arrival time must be after departure time")
    if bus.status == "cancelled":
        now = utc_now()
        active_holds = db.scalars(
            select(Hold)
            .where(Hold.bus_id == bus.id, Hold.status == "ACTIVE", Hold.expires_at > now)
            .with_for_update()
        ).all()
        for hold in active_holds:
            hold.status = "CANCELLED"
            bus.available_seats += hold.seats_count

        confirmed_bookings = db.scalars(
            select(Booking)
            .options(joinedload(Booking.bus), joinedload(Booking.cancellation))
            .where(Booking.bus_id == bus.id, Booking.status == "CONFIRMED")
            .with_for_update()
        ).unique().all()
        for booking in confirmed_bookings:
            fare_paid, _, _ = cancellation_amounts(booking)
            booking.status = "CANCELLED"
            booking.cancellation = BookingCancellation(
                booking_id=booking.id,
                reason=OPERATOR_CANCELLATION_REASON,
                fare_paid=fare_paid,
                cancellation_fee=0,
                refund_amount=fare_paid,
                cancelled_at=now,
            )
            bus.available_seats += booking.seats_count

    db.commit()
    db.refresh(bus)
    return {
        "id": bus.id,
        "operator_id": bus.operator_id,
        "operator_name": bus_operator_name(bus),
        "bus_number": bus.bus_number,
        "route_name": bus.route_name,
        "origin": bus.origin,
        "destination": bus.destination,
        "bus_type": bus.bus_type,
        "departure_time": as_utc(bus.departure_time),
        "arrival_time": as_utc(bus.arrival_time) if bus.arrival_time else None,
        "status": bus.status,
        "price_inr": bus.price_inr,
        "total_seats": bus.total_seats,
        "available_seats": bus.available_seats,
        "created_at": as_utc(bus.created_at),
    }

