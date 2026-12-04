from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from uuid import uuid4

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, joinedload, selectinload

from models import Booking, BookingSeat, Bus, BusSeat, Hold, HoldSeat, RideFeedback, User

OPERATOR_CANCELLATION_REASON = "Trip cancelled by operator"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def release_expired_holds(session: Session, target_bus_id: str | None = None) -> int:
    now = utc_now()
    expired_bus_ids = set(
        session.scalars(
            select(Hold.bus_id)
            .where(Hold.status == "ACTIVE", Hold.expires_at <= now)
            .distinct()
        )
    )
    if target_bus_id:
        expired_bus_ids.add(target_bus_id)
    if not expired_bus_ids:
        return 0

    locked_bus_ids = set(
        session.scalars(
            select(Bus.id)
            .where(Bus.id.in_(sorted(expired_bus_ids)))
            .order_by(Bus.id)
            .with_for_update()
        )
    )
    if not locked_bus_ids:
        return 0

    expired_holds = list(
        session.scalars(
            select(Hold)
            .where(
                Hold.bus_id.in_(sorted(locked_bus_ids)),
                Hold.status == "ACTIVE",
                Hold.expires_at <= now,
            )
            .order_by(Hold.bus_id, Hold.id)
        )
    )
    seats_by_bus: dict[str, int] = defaultdict(int)
    for hold in expired_holds:
        hold.status = "EXPIRED"
        seats_by_bus[hold.bus_id] += hold.seats_count
    for bus_id, seats in seats_by_bus.items():
        session.execute(
            update(Bus).where(Bus.id == bus_id).values(available_seats=Bus.available_seats + seats)
        )
    return len(expired_holds)


def hold_payload(hold: Hold) -> dict:
    bus = hold.bus
    return {
        "id": hold.id,
        "bus_id": hold.bus_id,
        "user_id": hold.user_id,
        "seats_count": hold.seats_count,
        "status": hold.status,
        "created_at": as_utc(hold.created_at),
        "expires_at": as_utc(hold.expires_at),
        "route_name": bus.route_name,
        "origin": bus.origin,
        "destination": bus.destination,
        "seat_numbers": [seat.seat_number for seat in hold.seat_assignments],
    }


def booking_payload(booking: Booking) -> dict:
    bus = booking.bus
    cancellation = booking.cancellation
    feedback = booking.feedback
    return {
        "id": booking.id,
        "hold_id": booking.hold_id,
        "bus_id": booking.bus_id,
        "user_id": booking.user_id,
        "seats_count": booking.seats_count,
        "idempotency_key": booking.idempotency_key,
        "status": booking.status,
        "confirmed_at": as_utc(booking.confirmed_at),
        "bus_status": bus.status,
        "origin": bus.origin,
        "destination": bus.destination,
        "route_name": bus.route_name,
        "bus_type": bus.bus_type,
        "departure_time": as_utc(bus.departure_time),
        "total_fare": float(
            (booking.fare_per_seat if booking.fare_per_seat is not None else bus.price_inr)
            * booking.seats_count
        ),
        "seat_numbers": [seat.seat_number for seat in booking.seat_assignments],
        "contact_email": booking.contact.email if booking.contact else None,
        "contact_mobile": booking.contact.mobile if booking.contact else None,
        "passengers": [
            {
                "seat_number": passenger.seat_number,
                "full_name": passenger.full_name,
                "age": passenger.age,
                "category": passenger.category,
            }
            for passenger in booking.passengers
        ],
        "cancellation_reason": cancellation.reason if cancellation else None,
        "cancelled_by_operator": bool(
            cancellation and cancellation.reason == OPERATOR_CANCELLATION_REASON
        ),
        "cancellation_fee": cancellation.cancellation_fee if cancellation else None,
        "refund_amount": cancellation.refund_amount if cancellation else None,
        "cancelled_at": as_utc(cancellation.cancelled_at) if cancellation else None,
        "feedback": ride_feedback_payload(feedback) if feedback else None,
    }


def ride_feedback_payload(feedback: RideFeedback) -> dict:
    return {
        "took_ride": feedback.took_ride,
        "rating": feedback.rating,
        "highlights": (
            [tag.strip() for tag in feedback.highlights.split(",") if tag.strip()]
            if feedback.highlights
            else None
        ),
        "no_show_reason": feedback.no_show_reason,
        "comment": feedback.comment,
        "created_at": as_utc(feedback.created_at),
    }


def seat_label(seat_index: int) -> str:
    row, position = divmod(seat_index, 4)
    row_label = ""
    while row >= 0:
        row, remainder = divmod(row, 26)
        row_label = chr(65 + remainder) + row_label
        row -= 1
    return f"{row_label}{position + 1}"


def seat_index_from_label(label: str) -> int:
    if not label or len(label) < 2 or not label[-1].isdigit():
        raise ValueError("Invalid seat label")
    row_value = 0
    for character in label[:-1]:
        if not "A" <= character <= "Z":
            raise ValueError("Invalid seat label")
        row_value = row_value * 26 + ord(character) - ord("A") + 1
    position = int(label[-1]) - 1
    if not 1 <= position + 1 <= 4 or row_value < 1:
        raise ValueError("Invalid seat label")
    seat_index = (row_value - 1) * 4 + position
    if seat_label(seat_index) != label:
        raise ValueError("Invalid seat label")
    return seat_index


def ensure_bus_seats(session: Session, bus: Bus) -> None:
    existing = set(session.scalars(
        select(BusSeat.seat_index).where(BusSeat.bus_id == bus.id)
    ))
    session.add_all(
        BusSeat(bus_id=bus.id, seat_index=index, seat_number=seat_label(index))
        for index in range(bus.total_seats)
        if index not in existing
    )


def confirmed_seat_indices(session: Session, bus_id: str) -> set[int]:
    return set(
        session.scalars(
            select(BookingSeat.seat_index)
            .join(Booking, Booking.id == BookingSeat.booking_id)
            .where(Booking.bus_id == bus_id, Booking.status == "CONFIRMED")
        )
    )


def backfill_active_hold_seats(session: Session, bus: Bus) -> set[int]:
    now = utc_now()
    holds = session.scalars(
        select(Hold)
        .options(selectinload(Hold.seat_assignments))
        .where(Hold.bus_id == bus.id, Hold.status == "ACTIVE", Hold.expires_at > now)
        .order_by(Hold.created_at, Hold.id)
    ).unique().all()
    occupied = confirmed_seat_indices(session, bus.id)
    for hold in holds:
        for seat in hold.seat_assignments:
            if seat.seat_index < 0 or seat.seat_index >= bus.total_seats or seat.seat_index in occupied:
                raise RuntimeError(f"Conflicting seat reservation on bus {bus.id}")
            occupied.add(seat.seat_index)
    for hold in holds:
        if len(hold.seat_assignments) > hold.seats_count:
            raise RuntimeError(f"Hold {hold.id} has more seats assigned than reserved")
        missing = hold.seats_count - len(hold.seat_assignments)
        free_indices = (index for index in range(bus.total_seats) if index not in occupied)
        for _ in range(missing):
            seat_index = next(free_indices, None)
            if seat_index is None:
                raise RuntimeError(f"Unable to assign reserved seats to hold {hold.id}")
            hold.seat_assignments.append(
                HoldSeat(seat_index=seat_index, seat_number=seat_label(seat_index))
            )
            occupied.add(seat_index)
    return occupied


def assign_booking_seats(
    session: Session,
    booking: Booking,
    bus: Bus,
    requested_indices: list[int] | None = None,
) -> bool:
    occupied = confirmed_seat_indices(session, bus.id)
    if requested_indices is None:
        available_indices = [index for index in range(bus.total_seats) if index not in occupied]
        if len(available_indices) < booking.seats_count:
            return False
        requested_indices = available_indices[: booking.seats_count]
    elif (
        len(requested_indices) != booking.seats_count
        or len(set(requested_indices)) != booking.seats_count
        or any(index < 0 or index >= bus.total_seats or index in occupied for index in requested_indices)
    ):
        return False

    booking.seat_assignments = [
        BookingSeat(
            seat_index=index,
            seat_number=seat_label(index),
        )
        for index in requested_indices
    ]
    return True


def backfill_booking_seats(session: Session) -> None:
    bookings = session.scalars(
        select(Booking)
        .options(joinedload(Booking.bus))
        .order_by(Booking.bus_id, Booking.confirmed_at, Booking.id)
    ).unique().all()
    for booking in bookings:
        if booking.seat_assignments:
            continue
        if booking.status == "CONFIRMED":
            if not assign_booking_seats(session, booking, booking.bus):
                raise RuntimeError(f"Unable to assign seat numbers to booking {booking.id}")
        else:
            booking.seat_assignments = [
                BookingSeat(seat_index=index, seat_number=seat_label(index))
                for index in range(booking.seats_count)
            ]
        session.flush()


def cancellation_amounts(booking: Booking) -> tuple[float, float, float]:
    fare_per_seat = booking.fare_per_seat if booking.fare_per_seat is not None else booking.bus.price_inr
    fare = (Decimal(str(fare_per_seat)) * booking.seats_count).quantize(
        Decimal("0.01"),
        rounding=ROUND_HALF_UP,
    )
    fee = (fare * Decimal("0.10")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return float(fare), float(fee), float(fare - fee)


def reconcile_bus_inventory(session: Session, bus: Bus) -> None:
    active_hold_seats = session.scalar(
        select(func.coalesce(func.sum(Hold.seats_count), 0)).where(
            Hold.bus_id == bus.id,
            Hold.status == "ACTIVE",
            Hold.expires_at > utc_now(),
        )
    ) or 0
    confirmed_seats = session.scalar(
        select(func.coalesce(func.sum(Booking.seats_count), 0)).where(
            Booking.bus_id == bus.id,
            Booking.status == "CONFIRMED",
        )
    ) or 0
    reserved_seats = int(active_hold_seats) + int(confirmed_seats)
    if reserved_seats > bus.total_seats:
        raise RuntimeError(
            f"Bus {bus.id} has {reserved_seats} active or confirmed seats but capacity is {bus.total_seats}"
        )
    bus.available_seats = bus.total_seats - reserved_seats


def find_booking_by_key(session: Session, key: str, user_id: str) -> Booking | None:
    return session.scalar(
        select(Booking)
        .options(joinedload(Booking.bus))
        .where(Booking.idempotency_key == key, Booking.user_id == user_id)
    )


def audit_bus(session: Session, bus: Bus) -> dict:
    active_holds = session.scalar(
        select(func.coalesce(func.sum(Hold.seats_count), 0)).where(
            Hold.bus_id == bus.id,
            Hold.status == "ACTIVE",
            Hold.expires_at > utc_now(),
        )
    ) or 0
    confirmed = session.scalar(
        select(func.coalesce(func.sum(Booking.seats_count), 0)).where(
            Booking.bus_id == bus.id,
            Booking.status == "CONFIRMED",
        )
    ) or 0
    return {
        "total_seats": bus.total_seats,
        "available_seats": bus.available_seats,
        "active_holds_seats": int(active_holds),
        "confirmed_seats": int(confirmed),
        "is_balanced": bus.total_seats == bus.available_seats + int(active_holds) + int(confirmed),
    }


def new_id() -> str:
    return str(uuid4())


def user_out(user: User) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role or "customer",
        "company_name": user.company_name,
        "student_verified": bool(
            user.student_verified
            and user.student_verification_type
            and user.student_verification_hash
        ),
    }
