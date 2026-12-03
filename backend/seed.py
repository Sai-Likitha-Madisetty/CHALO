from datetime import timedelta
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from auth import hash_password
from crud import ensure_bus_seats, utc_now
from models import Booking, Bus, Hold, User


ROUTES = [
    ("Hyderabad", "Bengaluru", "AC Sleeper", 30, 1199, 20, "TS09UB1021", "SRS Travels"),
    ("Hyderabad", "Bengaluru", "Volvo Multi-Axle Seater", 40, 1499, 19, "TS09UB1022", "Orange Tours"),
    ("Bengaluru", "Chennai", "AC Seater", 36, 899, 6, "KA01BC2031", "GreenLine"),
    ("Bengaluru", "Chennai", "Semi-Sleeper", 32, 999, 7, "KA01BC2032", "KPN Travels"),
    ("Kadapa", "Bengaluru", "AC Sleeper", 24, 1099, 19, "AP04KD3041", "Sri Krishna Travels"),
    ("Kadapa", "Bengaluru", "Non-AC Seater", 40, 699, 18, "AP04KD3042", "Rayalaseema Express"),
    ("Kadapa", "Hyderabad", "AC Sleeper", 30, 849, 21, "AP04KD3051", "Kaveri Travels"),
    ("Kadapa", "Hyderabad", "Semi-Sleeper", 36, 749, 20, "AP04KD3052", "Sri Balaji Travels"),
    ("Vijayawada", "Hyderabad", "AC Seater", 40, 799, 18, "AP16VJ4061", "Morning Star"),
    ("Vijayawada", "Hyderabad", "AC Sleeper", 28, 999, 21, "AP16VJ4062", "Sri Sai Travels"),
    ("Tirupati", "Chennai", "Non-AC Seater", 40, 499, 7, "AP03TP5071", "Seven Hills"),
    ("Tirupati", "Chennai", "AC Seater", 32, 649, 8, "AP03TP5072", "TTD Express"),
    ("Mumbai", "Pune", "Volvo AC Seater", 44, 599, 6, "MH02MU6081", "Neeta Travels"),
    ("Mumbai", "Goa", "AC Sleeper", 30, 1599, 20, "MH02MU6091", "Konkan Roadlines"),
]


def seed_database(session: Session) -> None:
    now = utc_now()
    operator = session.scalar(select(User).where(User.email == "demo@chalo.in"))
    if operator is None:
        operator = User(
            id=str(uuid4()),
            name="CHALO Demo Operator",
            email="demo@chalo.in",
            password_hash=hash_password("Demo@1234"),
            role="operator",
            company_name="CHALO Demo Travels",
            created_at=now,
        )
        session.add(operator)
        session.flush()
    else:
        operator.role = "operator"
        operator.company_name = operator.company_name or "CHALO Demo Travels"

    existing_numbers = set(session.scalars(select(Bus.bus_number).where(Bus.bus_number.is_not(None))))
    for index, (origin, destination, bus_type, capacity, price, departure_hour, number, name) in enumerate(ROUTES):
        days_offset = round(index * 30 / max(len(ROUTES) - 1, 1))
        departure = (now + timedelta(days=days_offset)).replace(
            hour=departure_hour,
            minute=0,
            second=0,
            microsecond=0,
        )
        if departure <= now:
            departure += timedelta(days=1)
        travel_hours = 4 if destination in {"Pune", "Chennai"} else 12 if destination == "Goa" else 8
        arrival = departure + timedelta(hours=travel_hours)
        if number in existing_numbers:
            sample_bus = session.scalar(
                select(Bus).where(Bus.bus_number == number, Bus.operator_id == operator.id)
            )
            if sample_bus and sample_bus.status == "scheduled":
                has_bookings = session.scalar(
                    select(Booking.id).where(Booking.bus_id == sample_bus.id).limit(1)
                )
                has_active_hold = session.scalar(
                    select(Hold.id)
                    .where(
                        Hold.bus_id == sample_bus.id,
                        Hold.status == "ACTIVE",
                        Hold.expires_at > now,
                    )
                    .limit(1)
                )
                if not has_bookings and not has_active_hold:
                    sample_bus.departure_time = departure
                    sample_bus.arrival_time = arrival
            continue
        bus = Bus(
            id=str(uuid4()),
            operator_id=operator.id,
            route_name=f"{origin} to {destination} {bus_type}",
            origin=origin,
            destination=destination,
            bus_type=bus_type,
            departure_time=departure,
            arrival_time=arrival,
            bus_number=number,
            operator_name=name,
            status="scheduled",
            price_inr=price,
            total_seats=capacity,
            available_seats=capacity,
            created_at=now,
        )
        session.add(bus)
        session.flush()
        ensure_bus_seats(session, bus)
    session.commit()
