from datetime import datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from auth import hash_password
from crud import utc_now
from models import Booking, Bus, Hold, User


def seed_database(session: Session) -> None:
    if session.scalar(select(Bus.id).limit(1)) is not None:
        return

    now = utc_now()
    operator = session.scalar(select(User).where(User.email == "demo@chalo.in"))
    if operator is None:
        operator = User(
            id=str(uuid4()),
            name="CHALO Demo Operator",
            email="demo@chalo.in",
            password_hash=hash_password("Demo@1234"),
            created_at=now,
        )
        session.add(operator)
        session.flush()

    routes = [
        ("Ongole → Hyderabad Midnight Express", "Ongole", "Hyderabad", "AC Sleeper 2+1", 36, 4, 899, 23),
        ("Vijayawada → Bengaluru Volvo Sleeper", "Vijayawada", "Bengaluru", "Volvo Semi-Sleeper", 40, 31, 1299, 20),
        ("Chennai → Tirupati EV Express", "Chennai", "Tirupati", "EV Express", 32, 32, 649, 8),
        ("Visakhapatnam → Hyderabad Garuda Plus", "Visakhapatnam", "Hyderabad", "AC Sleeper 2+1", 36, 28, 1099, 17),
        ("Tirupati → Bengaluru Sunrise Sleeper", "Tirupati", "Bengaluru", "Volvo Semi-Sleeper", 30, 19, 999, 21),
        ("Hyderabad → Chennai Coastal Express", "Hyderabad", "Chennai", "AC Sleeper 2+1", 40, 4, 1199, 22),
    ]
    for index, (name, origin, destination, bus_type, capacity, available, price, departure_hour) in enumerate(routes):
        bus = Bus(
            id=str(uuid4()),
            operator_id=operator.id,
            route_name=name,
            origin=origin,
            destination=destination,
            bus_type=bus_type,
            departure_time=now + timedelta(days=index + 1, hours=departure_hour),
            price_inr=price,
            total_seats=capacity,
            available_seats=available,
            created_at=now,
        )
        session.add(bus)
        session.flush()
        booked = capacity - available
        if booked:
            seed_hold = Hold(
                id=str(uuid4()),
                bus_id=bus.id,
                user_id=operator.id,
                seats_count=booked,
                status="CONFIRMED",
                created_at=now,
                expires_at=now,
            )
            session.add(seed_hold)
            session.flush()
            session.add(
                Booking(
                    id=str(uuid4()),
                    hold_id=seed_hold.id,
                    bus_id=bus.id,
                    user_id=operator.id,
                    seats_count=booked,
                    idempotency_key=str(uuid4()),
                    status="CONFIRMED",
                    confirmed_at=now,
                )
            )
    session.commit()
