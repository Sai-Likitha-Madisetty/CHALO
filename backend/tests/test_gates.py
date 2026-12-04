import asyncio
import hashlib
import os
import re
from datetime import datetime, timedelta, timezone
from uuid import uuid4

os.environ["DATABASE_URL"] = "sqlite:///./test_chalo.db"
os.environ["JWT_SECRET_KEY"] = "test-secret-key"

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select

from database import Base, SessionLocal, engine
from main import app
from models import (
    Booking,
    BookingCancellation,
    BookingContact,
    BookingPassenger,
    BookingSeat,
    Bus,
    BusSeat,
    Hold,
    HoldSeat,
    PasswordResetOTP,
    RideFeedback,
    User,
)


@pytest.fixture(autouse=True)
def clean_database():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    with SessionLocal() as session:
        session.query(BookingCancellation).delete()
        session.query(RideFeedback).delete()
        session.query(BookingContact).delete()
        session.query(BookingPassenger).delete()
        session.query(BookingSeat).delete()
        session.query(Booking).delete()
        session.query(HoldSeat).delete()
        session.query(Hold).delete()
        session.query(PasswordResetOTP).delete()
        session.query(BusSeat).delete()
        session.query(Bus).delete()
        session.query(User).delete()
        session.commit()


@pytest_asyncio.fixture
async def client():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as test_client:
        yield test_client


async def create_user(client, email: str):
    response = await client.post(
        "/api/auth/register",
        json={"name": email.split("@")[0], "email": email, "password": "Travel123!"},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def create_bus(client, token: str, total_seats: int = 5, route_name: str = "Test Express"):
    profile = await client.get("/api/auth/me", headers=auth(token))
    assert profile.status_code == 200, profile.text
    operator_token = token
    if profile.json()["role"] != "operator":
        operator = await client.post(
            "/api/auth/register",
            json={
                "name": "Test Operator",
                "email": f"test-operator-{uuid4().hex}@example.com",
                "password": "Travel123!",
                "role": "operator",
            },
        )
        assert operator.status_code == 201, operator.text
        operator_token = operator.json()["access_token"]
    response = await client.post(
        "/api/operator/buses",
        headers=auth(operator_token),
        json={
            "route_name": route_name,
            "origin": "Ongole",
            "destination": "Hyderabad",
            "bus_type": "AC Sleeper 2+1",
            "departure_time": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            "price_inr": 899,
            "total_seats": total_seats,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def set_bus_departure_weekday(bus_id: str, weekday: int):
    now = datetime.now(timezone.utc)
    days_ahead = (weekday - now.weekday()) % 7 or 7
    departure = (now + timedelta(days=days_ahead)).replace(
        hour=12,
        minute=0,
        second=0,
        microsecond=0,
    )
    with SessionLocal() as session:
        bus = session.get(Bus, bus_id)
        bus.departure_time = departure
        session.commit()


def auth(token: str):
    return {"Authorization": f"Bearer {token}"}


def mock_smtp(monkeypatch):
    import main

    messages = []
    instances = []

    class FakeSMTP:
        def __init__(self, host, port, context=None, timeout=None):
            self.host = host
            self.port = port
            self.context = context
            self.timeout = timeout
            self.login_args = None
            instances.append(self)

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def login(self, email, password):
            self.login_args = (email, password)

        def send_message(self, message):
            messages.append(message)

    monkeypatch.setattr(main.smtplib, "SMTP_SSL", FakeSMTP)
    return messages, instances


def extract_otp(message):
    match = re.search(r"\b([0-9]{6})\b", message.get_content())
    assert match
    return match.group(1)


async def audit(client, bus_id):
    response = await client.get(f"/api/buses/{bus_id}/audit")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["total_seats"] == data["available_seats"] + data["active_holds_seats"] + data["confirmed_seats"]
    assert data["is_balanced"] is True
    return data


@pytest.mark.asyncio
async def test_assistant_faq_fallback_answers_customer_and_operator_without_gemini_key(client, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    customer_answer = await client.post(
        "/assistant/ask",
        json={"message": "How long does my seat hold last?", "role": "customer"},
    )
    assert customer_answer.status_code == 200, customer_answer.text
    assert customer_answer.json()["engine"] == "faq"
    assert "2 minutes" in customer_answer.json()["answer"]
    assert "G2" in customer_answer.json()["answer"]

    operator_answer = await client.post(
        "/assistant/ask",
        json={"message": "How do I view passenger manifests?", "role": "operator"},
    )
    assert operator_answer.status_code == 200, operator_answer.text
    assert operator_answer.json()["engine"] == "faq"
    assert "Operator Studio" in operator_answer.json()["answer"]
    assert "View Manifest" in operator_answer.json()["answer"]

    typo_student_answer = await client.post(
        "/assistant/ask",
        json={"message": "How to get verified as a stduent", "role": "customer"},
    )
    assert typo_student_answer.status_code == 200, typo_student_answer.text
    assert typo_student_answer.json()["engine"] == "faq"
    assert "STUDENT10" in typo_student_answer.json()["answer"]
    assert ".res.in" in typo_student_answer.json()["answer"]
    assert "Graduation Year" in typo_student_answer.json()["answer"]
    assert "confirmation box" in typo_student_answer.json()["answer"]

    unmatched_answer = await client.post(
        "/assistant/ask",
        json={"message": "Can you help me with something unusual?", "role": "customer"},
    )
    assert unmatched_answer.status_code == 200, unmatched_answer.text
    assert unmatched_answer.json()["suggestions"]
    assert "Operator Studio" in unmatched_answer.json()["answer"]


@pytest.mark.asyncio
async def test_assistant_falls_back_when_gemini_request_fails(client, monkeypatch):
    import main

    connect_error = main.httpx.ConnectError
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")

    class OfflineGeminiClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def post(self, *_args, **_kwargs):
            raise connect_error("Gemini is offline")

    monkeypatch.setattr(main.httpx, "AsyncClient", OfflineGeminiClient)
    response = await client.post(
        "/assistant/ask",
        json={"message": "Can you help me with an unusual route issue?", "role": "customer"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["engine"] == "faq"
    assert response.json()["suggestions"]


@pytest.mark.asyncio
async def test_g1_concurrent_holds_never_oversell(client):
    user = await create_user(client, "racer@example.com")
    bus = await create_bus(client, user["access_token"], total_seats=5)

    responses = await asyncio.gather(
        *[
            client.post(
                f"/api/buses/{bus['id']}/hold",
                headers=auth(user["access_token"]),
                json={"seats_count": 1},
            )
            for _ in range(25)
        ]
    )

    successes = [response for response in responses if response.status_code == 201]
    assert len(successes) <= 5
    assert all(response.status_code in (201, 409) for response in responses)
    assert (await audit(client, bus["id"]))["available_seats"] >= 0


@pytest.mark.asyncio
async def test_g2_lazy_expiry_releases_seats_and_confirmation_returns_410(client):
    user = await create_user(client, "expiry@example.com")
    bus = await create_bus(client, user["access_token"], total_seats=2)
    hold_response = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 1},
    )
    assert hold_response.status_code == 201
    hold = hold_response.json()

    with SessionLocal() as session:
        db_hold = session.get(Hold, hold["id"])
        db_hold.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        session.commit()

    buses_response = await client.get("/api/buses")
    assert buses_response.status_code == 200
    refreshed_bus = next(item for item in buses_response.json() if item["id"] == bus["id"])
    assert refreshed_bus["available_seats"] == 2
    expired = await client.post(
        f"/api/holds/{hold['id']}/confirm",
        headers={**auth(user["access_token"]), "Idempotency-Key": str(uuid4())},
    )
    assert expired.status_code == 410
    assert (await audit(client, bus["id"]))["is_balanced"] is True


@pytest.mark.asyncio
async def test_past_departure_buses_are_hidden_and_cannot_be_booked(client):
    user = await create_user(client, "past-departure@example.com")
    bus = await create_bus(client, user["access_token"], total_seats=3)
    held = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 1},
    )
    assert held.status_code == 201, held.text

    with SessionLocal() as session:
        db_bus = session.get(Bus, bus["id"])
        db_bus.departure_time = datetime.now(timezone.utc) - timedelta(minutes=1)
        session.commit()

    listing = await client.get("/api/buses")
    assert listing.status_code == 200, listing.text
    assert all(item["id"] != bus["id"] for item in listing.json())

    new_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 1},
    )
    assert new_hold.status_code == 400
    assert new_hold.json()["detail"] == "Cannot book a bus whose departure time has already passed"

    idempotency_key = str(uuid4())
    confirmation = await client.post(
        f"/api/holds/{held.json()['id']}/confirm",
        headers={**auth(user["access_token"]), "Idempotency-Key": idempotency_key},
        json={"idempotency_key": idempotency_key},
    )
    assert confirmation.status_code == 400
    assert confirmation.json()["detail"] == "Cannot book a bus whose departure time has already passed"
    assert (await audit(client, bus["id"]))["is_balanced"] is True


@pytest.mark.asyncio
async def test_g3_repeated_confirmation_returns_one_booking(client):
    user = await create_user(client, "idempotent@example.com")
    bus = await create_bus(client, user["access_token"], total_seats=3)
    held = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 1},
    )
    hold_id = held.json()["id"]
    key = str(uuid4())

    responses = await asyncio.gather(
        *[
            client.post(
                f"/api/holds/{hold_id}/confirm",
                headers={**auth(user["access_token"]), "Idempotency-Key": key},
                json={"idempotency_key": key},
            )
            for _ in range(5)
        ]
    )

    assert all(response.status_code == 200 for response in responses), [response.text for response in responses]
    booking_ids = {response.json()["id"] for response in responses}
    assert len(booking_ids) == 1
    assert all(response.json() == responses[0].json() for response in responses)
    with SessionLocal() as session:
        rows = session.scalars(select(Booking).where(Booking.idempotency_key == key)).all()
        assert len(rows) == 1
    assert (await audit(client, bus["id"]))["is_balanced"] is True


@pytest.mark.asyncio
async def test_g4_foreign_user_cannot_confirm_or_cancel_hold(client):
    owner = await create_user(client, "owner@example.com")
    other = await create_user(client, "other@example.com")
    bus = await create_bus(client, owner["access_token"])
    held = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(owner["access_token"]),
        json={"seats_count": 1},
    )
    hold_id = held.json()["id"]

    confirmation = await client.post(
        f"/api/holds/{hold_id}/confirm",
        headers={**auth(other["access_token"]), "Idempotency-Key": str(uuid4())},
        json={"idempotency_key": str(uuid4())},
    )
    cancellation = await client.post(
        f"/api/holds/{hold_id}/cancel",
        headers=auth(other["access_token"]),
    )
    assert confirmation.status_code == 403
    assert cancellation.status_code == 403

    key = str(uuid4())
    confirmed = await client.post(
        f"/api/holds/{hold_id}/confirm",
        headers={**auth(owner["access_token"]), "Idempotency-Key": key},
        json={"idempotency_key": key},
    )
    assert confirmed.status_code == 200
    foreign_booking_cancel = await client.post(
        f"/api/bookings/{confirmed.json()['id']}/cancel",
        headers=auth(other["access_token"]),
        json={"reason": "Change of plans"},
    )
    assert foreign_booking_cancel.status_code == 403
    assert (await audit(client, bus["id"]))["is_balanced"] is True


@pytest.mark.asyncio
async def test_customers_cannot_list_buses_through_operator_endpoint(client):
    customer = await create_user(client, "customer-portal@example.com")
    response = await client.post(
        "/operator/buses",
        headers=auth(customer["access_token"]),
        json={
            "route_name": "Ongole → Hyderabad",
            "origin": "Ongole",
            "destination": "Hyderabad",
            "bus_type": "AC Seater",
            "departure_time": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            "price_inr": 799,
            "total_seats": 24,
        },
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "Only operator accounts can list buses"

    legacy_route = await client.post(
        "/api/buses",
        headers=auth(customer["access_token"]),
        json={
            "route_name": "Legacy customer route",
            "origin": "Ongole",
            "destination": "Hyderabad",
            "bus_type": "AC Seater",
            "departure_time": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            "price_inr": 799,
            "total_seats": 24,
        },
    )
    assert legacy_route.status_code == 403


@pytest.mark.asyncio
async def test_operator_fleet_manifest_and_ownership(client):
    registration = await client.post(
        "/auth/signup",
        json={
            "name": "Kaveri Admin",
            "email": "operator@example.com",
            "password": "Travel123!",
            "role": "operator",
            "company_name": "Kaveri Travels",
        },
    )
    assert registration.status_code == 201, registration.text
    operator = registration.json()
    assert operator["user"]["role"] == "operator"
    assert operator["user"]["company_name"] == "Kaveri Travels"
    profile = await client.get("/auth/me", headers=auth(operator["access_token"]))
    assert profile.status_code == 200
    assert profile.json()["role"] == "operator"

    departure = datetime.now(timezone.utc) + timedelta(days=1)
    bus_response = await client.post(
        "/operator/buses",
        headers=auth(operator["access_token"]),
        json={
            "route_name": "Ongole → Hyderabad",
            "origin": "Ongole",
            "destination": "Hyderabad",
            "bus_type": "AC Sleeper",
            "bus_number": "AP04CH1234",
            "operator_name": "Kaveri Travels",
            "departure_time": departure.isoformat(),
            "arrival_time": (departure + timedelta(hours=6)).isoformat(),
            "price_inr": 899,
            "total_seats": 20,
        },
    )
    assert bus_response.status_code == 201, bus_response.text
    bus = bus_response.json()
    assert bus["total_seats"] == 20
    assert bus["available_seats"] == 20
    assert bus["bus_number"] == "AP04CH1234"
    with SessionLocal() as session:
        assert session.query(BusSeat).filter(BusSeat.bus_id == bus["id"]).count() == 20

    first_hold_response = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(operator["access_token"]),
        json={"seats_count": 1},
    )
    assert first_hold_response.status_code == 201
    first_hold = first_hold_response.json()
    booking_key = str(uuid4())
    confirmed = await client.post(
        f"/api/holds/{first_hold['id']}/confirm",
        headers={**auth(operator["access_token"]), "Idempotency-Key": booking_key},
        json={
            "idempotency_key": booking_key,
            "contact_email": "passenger@example.com",
            "contact_mobile": "+15551234567",
            "passengers": [{
                "seat_number": first_hold["seat_numbers"][0],
                "full_name": "Maya Passenger",
                "age": 31,
                "category": "General",
            }],
        },
    )
    assert confirmed.status_code == 200, confirmed.text

    second_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(operator["access_token"]),
        json={"seats_count": 1},
    )
    assert second_hold.status_code == 201
    fleet_response = await client.get("/operator/buses", headers=auth(operator["access_token"]))
    assert fleet_response.status_code == 200, fleet_response.text
    fleet_bus = fleet_response.json()[0]
    assert fleet_bus["booked_seats"] == 1
    assert fleet_bus["held_seats"] == 1
    assert fleet_bus["available_seats"] == 18
    assert fleet_bus["total_seats"] == 20
    assert fleet_bus["confirmed_bookings"] == 1
    assert fleet_bus["revenue"] == 899

    manifest_response = await client.get(
        f"/operator/buses/{bus['id']}/bookings",
        headers=auth(operator["access_token"]),
    )
    assert manifest_response.status_code == 200, manifest_response.text
    manifest = manifest_response.json()
    assert len(manifest["seats"]) == 20
    booked_seat = next(seat for seat in manifest["seats"] if seat["status"] == "booked")
    held_seat = next(seat for seat in manifest["seats"] if seat["status"] == "held")
    assert booked_seat["passenger_name"] == "Maya Passenger"
    assert booked_seat["passenger_email"] == "passenger@example.com"
    assert booked_seat["booking_reference"] == confirmed.json()["id"]
    assert held_seat["hold_reference"] == second_hold.json()["id"]
    assert sum(seat["status"] == "available" for seat in manifest["seats"]) == 18

    other_registration = await client.post(
        "/api/auth/signup",
        json={
            "name": "Other Operator",
            "email": "another-operator@example.com",
            "password": "Travel123!",
            "role": "operator",
        },
    )
    assert other_registration.status_code == 201
    other_token = other_registration.json()["access_token"]
    forbidden_manifest = await client.get(
        f"/api/operator/buses/{bus['id']}/bookings",
        headers=auth(other_token),
    )
    forbidden_edit = await client.patch(
        f"/api/operator/buses/{bus['id']}",
        headers=auth(other_token),
        json={"price_inr": 999},
    )
    assert forbidden_manifest.status_code == 403
    assert forbidden_edit.status_code == 403

    edited = await client.patch(
        f"/api/operator/buses/{bus['id']}",
        headers=auth(operator["access_token"]),
        json={"price_inr": 999},
    )
    assert edited.status_code == 200, edited.text
    updated_fleet = await client.get("/api/operator/buses", headers=auth(operator["access_token"]))
    assert updated_fleet.json()[0]["revenue"] == 899
    assert (await client.get("/api/bookings/me", headers=auth(operator["access_token"]))).json()[0]["total_fare"] == 899
    cancelled_trip = await client.patch(
        f"/operator/buses/{bus['id']}",
        headers=auth(operator["access_token"]),
        json={"status": "cancelled"},
    )
    assert cancelled_trip.status_code == 200
    assert cancelled_trip.json()["status"] == "cancelled"
    rejected_confirmation = await client.post(
        f"/api/holds/{second_hold.json()['id']}/confirm",
        headers={**auth(operator["access_token"]), "Idempotency-Key": str(uuid4())},
        json={"idempotency_key": str(uuid4())},
    )
    assert rejected_confirmation.status_code == 409
    assert (await audit(client, bus["id"]))["is_balanced"] is True


@pytest.mark.asyncio
async def test_operator_cancellation_cancels_bookings_and_releases_holds(client):
    registration = await client.post(
        "/auth/signup",
        json={
            "name": "Route Operator",
            "email": "route-operator@example.com",
            "password": "Travel123!",
            "role": "operator",
        },
    )
    assert registration.status_code == 201, registration.text
    operator_token = registration.json()["access_token"]
    departure = datetime.now(timezone.utc) + timedelta(days=1)
    bus_response = await client.post(
        "/operator/buses",
        headers=auth(operator_token),
        json={
            "route_name": "Ongole → Hyderabad",
            "origin": "Ongole",
            "destination": "Hyderabad",
            "bus_type": "AC Seater",
            "departure_time": departure.isoformat(),
            "price_inr": 899,
            "total_seats": 4,
        },
    )
    assert bus_response.status_code == 201, bus_response.text
    bus = bus_response.json()
    passenger = await create_user(client, "cancelled-passenger@example.com")
    passenger_headers = auth(passenger["access_token"])

    booking_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=passenger_headers,
        json={"seats_count": 1},
    )
    assert booking_hold.status_code == 201
    key = str(uuid4())
    confirmed = await client.post(
        f"/api/holds/{booking_hold.json()['id']}/confirm",
        headers={**passenger_headers, "Idempotency-Key": key},
        json={"idempotency_key": key},
    )
    assert confirmed.status_code == 200, confirmed.text

    active_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=passenger_headers,
        json={"seats_count": 1},
    )
    assert active_hold.status_code == 201

    cancelled_bus = await client.patch(
        f"/operator/buses/{bus['id']}",
        headers=auth(operator_token),
        json={"status": "cancelled"},
    )
    assert cancelled_bus.status_code == 200, cancelled_bus.text
    assert cancelled_bus.json()["available_seats"] == bus["total_seats"]

    passenger_bookings = await client.get("/api/bookings/me", headers=passenger_headers)
    assert passenger_bookings.status_code == 200, passenger_bookings.text
    cancelled_booking = passenger_bookings.json()[0]
    assert cancelled_booking["status"] == "CANCELLED"
    assert cancelled_booking["bus_status"] == "cancelled"
    assert cancelled_booking["cancelled_by_operator"] is True
    assert cancelled_booking["cancellation_reason"] == "Trip cancelled by operator"
    assert cancelled_booking["refund_amount"] == 899

    with SessionLocal() as session:
        assert session.get(Hold, active_hold.json()["id"]).status == "CANCELLED"
    assert (await audit(client, bus["id"]))["is_balanced"] is True


@pytest.mark.asyncio
async def test_student_pass_discount_is_saved_at_confirmation(client):
    customer = await create_user(client, "student@gmail.com")
    bus = await create_bus(client, customer["access_token"])
    hold_response = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(customer["access_token"]),
        json={"seats_count": 1},
    )
    assert hold_response.status_code == 201
    hold = hold_response.json()
    key = str(uuid4())
    rejected = await client.post(
        f"/api/holds/{hold['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": key},
        json={"idempotency_key": key, "promo_code": "STUDENT10"},
    )
    assert rejected.status_code == 422
    assert "requires an academic email" in rejected.json()["detail"].lower()

    invalid_student_details = await client.post(
        f"/api/holds/{hold['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": key},
        json={
            "idempotency_key": key,
            "promo_code": "STUDENT10",
            "student_college_name": "AB12",
            "student_id": "randomword",
            "student_graduation_year": 2031,
            "student_enrollment_confirmed": True,
        },
    )
    assert invalid_student_details.status_code == 422

    confirmed = await client.post(
        f"/api/holds/{hold['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": key},
        json={
            "idempotency_key": key,
            "promo_code": "STUDENT10",
            "student_college_name": "CHALO University",
            "student_id": "23A91A0501",
            "student_graduation_year": 2027,
            "student_enrollment_confirmed": True,
        },
    )
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["total_fare"] == 809.1

    with SessionLocal() as session:
        student = session.get(User, customer["user"]["id"])
        assert student.student_verified is True
        assert student.student_verification_type == "college_id"
        assert student.student_verification_hash

    repeat_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(customer["access_token"]),
        json={"seats_count": 1},
    )
    assert repeat_hold.status_code == 201
    repeat_key = str(uuid4())
    repeat_booking = await client.post(
        f"/api/holds/{repeat_hold.json()['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": repeat_key},
        json={"idempotency_key": repeat_key, "promo_code": "STUDENT10"},
    )
    assert repeat_booking.status_code == 200, repeat_booking.text
    assert repeat_booking.json()["total_fare"] == 809.1

    reset = await client.post(
        "/api/auth/student-verification/reset",
        headers=auth(customer["access_token"]),
    )
    assert reset.status_code == 200, reset.text
    assert reset.json()["student_verified"] is False

    third_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(customer["access_token"]),
        json={"seats_count": 1},
    )
    assert third_hold.status_code == 201
    third_key = str(uuid4())
    after_reset = await client.post(
        f"/api/holds/{third_hold.json()['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": third_key},
        json={"idempotency_key": third_key, "promo_code": "STUDENT10"},
    )
    assert after_reset.status_code == 422


@pytest.mark.asyncio
async def test_student_pass_accepts_academic_account_email(client):
    customer = await create_user(client, "rider@college.ac.in")
    bus = await create_bus(client, customer["access_token"])
    held = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(customer["access_token"]),
        json={"seats_count": 1},
    )
    assert held.status_code == 201
    key = str(uuid4())
    confirmed = await client.post(
        f"/api/holds/{held.json()['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": key},
        json={"idempotency_key": key, "promo_code": "STUDENT10"},
    )
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["total_fare"] == 809.1
    profile = await client.get("/api/auth/me", headers=auth(customer["access_token"]))
    assert profile.status_code == 200
    assert profile.json()["student_verified"] is True


@pytest.mark.asyncio
async def test_firstchalo_rejects_users_with_a_confirmed_booking(client):
    customer = await create_user(client, "repeat-rider@example.com")
    bus = await create_bus(client, customer["access_token"], total_seats=5)

    first_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(customer["access_token"]),
        json={"seats_count": 1},
    )
    first_key = str(uuid4())
    first_booking = await client.post(
        f"/api/holds/{first_hold.json()['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": first_key},
        json={"idempotency_key": first_key},
    )
    assert first_booking.status_code == 200, first_booking.text

    second_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(customer["access_token"]),
        json={"seats_count": 1},
    )
    assert second_hold.status_code == 201
    second_key = str(uuid4())
    rejected = await client.post(
        f"/api/holds/{second_hold.json()['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": second_key},
        json={"idempotency_key": second_key, "promo_code": "FIRSTCHALO"},
    )
    assert rejected.status_code == 422
    assert rejected.json()["detail"] == "FIRSTCHALO is valid only on your first confirmed ride."


@pytest.mark.parametrize(
    ("promo_code", "seat_count", "expected_total", "departure_weekday"),
    [
        ("FIRSTCHALO", 2, 1648.0, None),
        ("WEEKEND20", 1, 764.15, 5),
        ("WEEKEND20", 2, 1598.0, 6),
    ],
)
@pytest.mark.asyncio
async def test_additional_promo_discounts_are_saved_at_confirmation(
    client, promo_code, seat_count, expected_total, departure_weekday
):
    customer = await create_user(client, f"{promo_code.lower()}-{seat_count}@example.com")
    bus = await create_bus(client, customer["access_token"])
    if departure_weekday is not None:
        set_bus_departure_weekday(bus["id"], departure_weekday)
    held = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(customer["access_token"]),
        json={"seats_count": seat_count},
    )
    assert held.status_code == 201
    key = str(uuid4())
    confirmed = await client.post(
        f"/api/holds/{held.json()['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": key},
        json={"idempotency_key": key, "promo_code": promo_code},
    )
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["total_fare"] == expected_total


@pytest.mark.parametrize(("weekday", "weekday_name"), [(0, "Monday"), (4, "Friday")])
@pytest.mark.asyncio
async def test_weekend20_rejects_weekday_bus_departures(client, weekday, weekday_name):
    customer = await create_user(client, f"weekday-{weekday_name.lower()}@example.com")
    bus = await create_bus(client, customer["access_token"])
    set_bus_departure_weekday(bus["id"], weekday)
    held = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(customer["access_token"]),
        json={"seats_count": 1},
    )
    assert held.status_code == 201

    key = str(uuid4())
    rejected = await client.post(
        f"/api/holds/{held.json()['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": key},
        json={"idempotency_key": key, "promo_code": "WEEKEND20"},
    )
    assert rejected.status_code == 422
    assert rejected.json()["detail"] == (
        "WEEKEND20 is only valid for trips departing Saturday or Sunday in India Standard Time."
    )
    inventory = await audit(client, bus["id"])
    assert inventory["available_seats"] == bus["total_seats"] - 1
    assert inventory["active_holds_seats"] == 1


@pytest.mark.asyncio
async def test_g5_audit_reconciles_holds_confirmations_expiry_and_cancellations(client):
    user = await create_user(client, "audit@example.com")
    bus = await create_bus(client, user["access_token"], total_seats=5)

    first_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 2},
    )
    assert (await audit(client, bus["id"]))["active_holds_seats"] == 2

    key = str(uuid4())
    confirmed = await client.post(
        f"/api/holds/{first_hold.json()['id']}/confirm",
        headers={**auth(user["access_token"]), "Idempotency-Key": key},
        json={"idempotency_key": key},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["seat_numbers"] == ["A1", "A2"]
    assert (await audit(client, bus["id"]))["confirmed_seats"] == 2

    second_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 1},
    )
    cancelled_hold = await client.post(
        f"/api/holds/{second_hold.json()['id']}/cancel",
        headers=auth(user["access_token"]),
    )
    assert cancelled_hold.status_code == 200
    assert (await audit(client, bus["id"]))["available_seats"] == 3

    third_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 1},
    )
    third_key = str(uuid4())
    third_booking = await client.post(
        f"/api/holds/{third_hold.json()['id']}/confirm",
        headers={**auth(user["access_token"]), "Idempotency-Key": third_key},
        json={"idempotency_key": third_key},
    )
    assert third_booking.status_code == 200
    assert third_booking.json()["seat_numbers"] == ["A3"]
    released_third = await client.post(
        f"/api/bookings/{third_booking.json()['id']}/cancel",
        headers=auth(user["access_token"]),
        json={"reason": "Found another bus"},
    )
    assert released_third.status_code == 200

    cancelled_booking = await client.post(
        f"/api/bookings/{confirmed.json()['id']}/cancel",
        headers=auth(user["access_token"]),
        json={"reason": "Change of plans"},
    )
    assert cancelled_booking.status_code == 200
    cancellation = cancelled_booking.json()
    assert cancellation["seat_numbers"] == ["A1", "A2"]
    assert cancellation["fare_paid"] == 1798.0
    assert cancellation["cancellation_fee"] == 179.8
    assert cancellation["refund_amount"] == 1618.2
    result = await audit(client, bus["id"])
    assert result["available_seats"] == 5
    assert result["confirmed_seats"] == 0

    booking_history = await client.get(
        "/api/bookings/me",
        headers=auth(user["access_token"]),
    )
    cancelled_history = next(
        booking for booking in booking_history.json() if booking["id"] == confirmed.json()["id"]
    )
    assert cancelled_history["status"] == "CANCELLED"
    assert cancelled_history["seat_numbers"] == ["A1", "A2"]
    assert cancelled_history["cancellation_reason"] == "Change of plans"
    assert cancelled_history["refund_amount"] == 1618.2


@pytest.mark.asyncio
async def test_restart_releases_expired_holds_and_reconciles_persisted_inventory(client):
    user = await create_user(client, "restart-audit@example.com")
    bus = await create_bus(client, user["access_token"], total_seats=5)

    booking_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 1},
    )
    booking_key = str(uuid4())
    booking = await client.post(
        f"/api/holds/{booking_hold.json()['id']}/confirm",
        headers={**auth(user["access_token"]), "Idempotency-Key": booking_key},
        json={"idempotency_key": booking_key},
    )
    assert booking.status_code == 200
    active_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 1},
    )
    expired_hold = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 1},
    )
    assert active_hold.status_code == expired_hold.status_code == 201

    with SessionLocal() as session:
        session.get(Hold, expired_hold.json()["id"]).expires_at = (
            datetime.now(timezone.utc) - timedelta(seconds=1)
        )
        session.get(Bus, bus["id"]).available_seats = 0
        session.commit()

    async with app.router.lifespan_context(app):
        pass

    with SessionLocal() as session:
        assert session.get(Hold, expired_hold.json()["id"]).status == "EXPIRED"
        assert session.get(Hold, active_hold.json()["id"]).status == "ACTIVE"

    inventory = await audit(client, bus["id"])
    assert inventory["available_seats"] == 3
    assert inventory["active_holds_seats"] == 1
    assert inventory["confirmed_seats"] == 1
    history = await client.get("/api/bookings/me", headers=auth(user["access_token"]))
    assert history.status_code == 200
    assert any(item["id"] == booking.json()["id"] for item in history.json())


@pytest.mark.asyncio
async def test_passenger_cannot_cancel_booking_after_departure(client):
    customer = await create_user(client, "past-trip-cancel@example.com")
    bus = await create_bus(client, customer["access_token"])
    held = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(customer["access_token"]),
        json={"seats_count": 1},
    )
    assert held.status_code == 201
    key = str(uuid4())
    confirmed = await client.post(
        f"/api/holds/{held.json()['id']}/confirm",
        headers={**auth(customer["access_token"]), "Idempotency-Key": key},
        json={"idempotency_key": key},
    )
    assert confirmed.status_code == 200

    with SessionLocal() as session:
        trip = session.get(Bus, bus["id"])
        trip.departure_time = datetime.now(timezone.utc) - timedelta(minutes=1)
        session.commit()

    cancellation = await client.post(
        f"/api/bookings/{confirmed.json()['id']}/cancel",
        headers=auth(customer["access_token"]),
        json={"reason": "Change of plans"},
    )
    assert cancellation.status_code == 400
    assert cancellation.json()["detail"] == "Cannot cancel a ticket after the bus departure time has passed"


@pytest.mark.asyncio
async def test_post_ride_feedback_is_saved_once_and_summarized_for_operator(client):
    operator_response = await client.post(
        "/api/auth/register",
        json={
            "name": "Feedback Operator",
            "email": "feedback-operator@example.com",
            "password": "Travel123!",
            "role": "operator",
            "company_name": "Feedback Lines",
        },
    )
    assert operator_response.status_code == 201, operator_response.text
    operator_token = operator_response.json()["access_token"]
    bus = await create_bus(client, operator_token)
    passenger = await create_user(client, "feedback-passenger@example.com")
    other_passenger = await create_user(client, "feedback-other@example.com")

    async def confirm_seat():
        held = await client.post(
            f"/api/buses/{bus['id']}/hold",
            headers=auth(passenger["access_token"]),
            json={"seats_count": 1},
        )
        assert held.status_code == 201
        key = str(uuid4())
        response = await client.post(
            f"/api/holds/{held.json()['id']}/confirm",
            headers={**auth(passenger["access_token"]), "Idempotency-Key": key},
            json={"idempotency_key": key},
        )
        assert response.status_code == 200, response.text
        return response.json()

    travelled_booking = await confirm_seat()
    no_show_booking = await confirm_seat()

    missing_rating = await client.post(
        f"/api/bookings/{travelled_booking['id']}/feedback",
        headers=auth(passenger["access_token"]),
        json={"took_ride": True},
    )
    assert missing_rating.status_code == 422

    travelled_feedback = await client.post(
        f"/bookings/{travelled_booking['id']}/feedback",
        headers=auth(passenger["access_token"]),
        json={
            "took_ride": True,
            "rating": 5,
            "highlights": ["On-time departure", "Clean cabin"],
            "comment": "A smooth trip.",
        },
    )
    assert travelled_feedback.status_code == 201, travelled_feedback.text
    assert travelled_feedback.json()["rating"] == 5
    assert travelled_feedback.json()["highlights"] == ["On-time departure", "Clean cabin"]

    duplicate = await client.post(
        f"/api/bookings/{travelled_booking['id']}/feedback",
        headers=auth(passenger["access_token"]),
        json={"took_ride": True, "rating": 4},
    )
    assert duplicate.status_code == 409

    forbidden = await client.post(
        f"/api/bookings/{no_show_booking['id']}/feedback",
        headers=auth(other_passenger["access_token"]),
        json={"took_ride": False, "no_show_reason": "Missed bus"},
    )
    assert forbidden.status_code == 403

    no_show_feedback = await client.post(
        f"/api/bookings/{no_show_booking['id']}/feedback",
        headers=auth(passenger["access_token"]),
        json={
            "took_ride": False,
            "no_show_reason": "Change of plans",
            "comment": "Plans changed at the last minute.",
        },
    )
    assert no_show_feedback.status_code == 201, no_show_feedback.text
    assert no_show_feedback.json()["took_ride"] is False
    assert no_show_feedback.json()["rating"] is None

    bookings = await client.get("/my-bookings", headers=auth(passenger["access_token"]))
    by_id = {booking["id"]: booking for booking in bookings.json()}
    assert by_id[travelled_booking["id"]]["feedback"]["rating"] == 5
    assert by_id[no_show_booking["id"]]["feedback"]["no_show_reason"] == "Change of plans"
    bookings_alias = await client.get("/bookings", headers=auth(passenger["access_token"]))
    assert next(item for item in bookings_alias.json() if item["id"] == travelled_booking["id"])["feedback"]["rating"] == 5

    fleet = await client.get("/operator/buses", headers=auth(operator_token))
    assert fleet.status_code == 200, fleet.text
    rated_bus = next(item for item in fleet.json() if item["id"] == bus["id"])
    assert rated_bus["average_rating"] == 5
    assert rated_bus["feedback_count"] == 2


@pytest.mark.asyncio
async def test_selected_seats_and_passenger_details_round_trip(client):
    user = await create_user(client, "seat-details@example.com")
    bus = await create_bus(client, user["access_token"], total_seats=8)
    held = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 2, "seat_numbers": ["A2", "B1"]},
    )
    assert held.status_code == 201, held.text
    hold = held.json()
    assert hold["seat_numbers"] == ["A2", "B1"]

    active_bus = next(
        item for item in (await client.get("/api/buses")).json() if item["id"] == bus["id"]
    )
    assert active_bus["held_seats"] == ["A2", "B1"]
    conflict = await client.post(
        f"/api/buses/{bus['id']}/hold",
        headers=auth(user["access_token"]),
        json={"seats_count": 1, "seat_numbers": ["A2"]},
    )
    assert conflict.status_code == 409

    key = str(uuid4())
    confirmed = await client.post(
        f"/api/holds/{hold['id']}/confirm",
        headers={**auth(user["access_token"]), "Idempotency-Key": key},
        json={
            "idempotency_key": key,
            "contact_email": "buyer@example.com",
            "contact_mobile": "+15551234567",
            "passengers": [
                {"seat_number": "A2", "full_name": "Maya Rider", "age": 32, "category": "General"},
                {"seat_number": "B1", "full_name": "Lee Rider", "age": 67, "category": "Senior"},
            ],
        },
    )
    assert confirmed.status_code == 200, confirmed.text
    booking = confirmed.json()
    assert booking["seat_numbers"] == ["A2", "B1"]
    assert booking["total_fare"] == 1798.0
    assert booking["contact_email"] == "buyer@example.com"
    assert booking["contact_mobile"] == "+15551234567"
    assert [passenger["full_name"] for passenger in booking["passengers"]] == [
        "Maya Rider",
        "Lee Rider",
    ]

    booking_history = await client.get(
        "/api/bookings/me",
        headers=auth(user["access_token"]),
    )
    saved_booking = next(
        item for item in booking_history.json() if item["id"] == booking["id"]
    )
    assert saved_booking["contact_email"] == "buyer@example.com"
    assert [passenger["seat_number"] for passenger in saved_booking["passengers"]] == [
        "A2",
        "B1",
    ]

    confirmed_bus = next(
        item for item in (await client.get("/api/buses")).json() if item["id"] == bus["id"]
    )
    assert confirmed_bus["sold_seats"] == ["A2", "B1"]
    assert confirmed_bus["held_seats"] == []

    cancelled = await client.post(
        f"/api/bookings/{booking['id']}/cancel",
        headers=auth(user["access_token"]),
        json={"reason": "Change of plans"},
    )
    assert cancelled.status_code == 200, cancelled.text
    released_bus = next(
        item for item in (await client.get("/api/buses")).json() if item["id"] == bus["id"]
    )
    assert released_bus["sold_seats"] == []
    assert released_bus["available_seats"] == 8


@pytest.mark.asyncio
async def test_startup_seeds_demo_routes_and_reconciled_inventory(client):
    async with app.router.lifespan_context(app):
        response = await client.post("/api/auth/demo")
        assert response.status_code == 200
        login = await client.post(
            "/api/auth/login",
            json={"email": "demo@chalo.in", "password": "Demo@1234"},
        )
        assert login.status_code == 200
        token = response.json()["access_token"]
        routes_response = await client.get("/api/buses")
        assert routes_response.status_code == 200
        routes = routes_response.json()
        assert len(routes) == 14
        assert {
            (route["origin"], route["destination"], route["bus_type"], route["total_seats"])
            for route in routes
        } >= {
            ("Hyderabad", "Bengaluru", "AC Sleeper", 30),
            ("Hyderabad", "Bengaluru", "Volvo Multi-Axle Seater", 40),
            ("Bengaluru", "Chennai", "AC Seater", 36),
            ("Bengaluru", "Chennai", "Semi-Sleeper", 32),
            ("Kadapa", "Bengaluru", "AC Sleeper", 24),
            ("Kadapa", "Bengaluru", "Non-AC Seater", 40),
            ("Kadapa", "Hyderabad", "AC Sleeper", 30),
            ("Kadapa", "Hyderabad", "Semi-Sleeper", 36),
            ("Vijayawada", "Hyderabad", "AC Seater", 40),
            ("Vijayawada", "Hyderabad", "AC Sleeper", 28),
            ("Tirupati", "Chennai", "Non-AC Seater", 40),
            ("Tirupati", "Chennai", "AC Seater", 32),
            ("Mumbai", "Pune", "Volvo AC Seater", 44),
            ("Mumbai", "Goa", "AC Sleeper", 30),
        }
        with SessionLocal() as session:
            for route in routes:
                seat_count = session.query(BusSeat).filter(BusSeat.bus_id == route["id"]).count()
                assert seat_count == route["total_seats"]
        booking_response = await client.get("/api/bookings/me", headers=auth(token))
        assert booking_response.status_code == 200
        assert all(
            len(booking["seat_numbers"]) == booking["seats_count"]
            for booking in booking_response.json()
        )
        route_audits = [await audit(client, route["id"]) for route in routes]
        assert all(route_audit["is_balanced"] for route_audit in route_audits)


@pytest.mark.asyncio
async def test_password_reset_otp_updates_password_and_cannot_be_reused(client, monkeypatch):
    await create_user(client, "reset@example.com")
    monkeypatch.setenv("SMTP_EMAIL", "sender@gmail.com")
    monkeypatch.setenv("SMTP_APP_PASSWORD", "test-app-password")
    sent_messages, smtp_instances = mock_smtp(monkeypatch)

    requested = await client.post(
        "/api/auth/forgot-password",
        json={"email": "RESET@example.com"},
    )
    assert requested.status_code == 200
    assert requested.json() == {
        "message": "If an account exists for that email, a 6-digit verification code has been sent."
    }
    assert len(sent_messages) == 1
    message = sent_messages[0]
    otp = extract_otp(message)
    email = "reset@example.com"
    assert message["From"] == "CHALO! Security <sender@gmail.com>"
    assert message["To"] == email
    assert len(otp) == 6 and otp.isdigit()
    assert otp not in requested.text
    assert smtp_instances[0].host == "smtp.gmail.com"
    assert smtp_instances[0].port == 465
    assert smtp_instances[0].login_args == ("sender@gmail.com", "test-app-password")
    assert smtp_instances[0].timeout == 10
    with SessionLocal() as session:
        reset_record = session.get(PasswordResetOTP, email)
        assert reset_record.otp_hash == hashlib.sha256(otp.encode("utf-8")).hexdigest()
        assert reset_record.attempts == 0
        assert reset_record.expires_at.replace(tzinfo=timezone.utc) > datetime.now(timezone.utc)

    completed = await client.post(
        "/api/auth/reset-password",
        json={"email": "RESET@example.com", "otp": otp, "new_password": "NewTravel456!"},
    )
    assert completed.status_code == 200
    assert (await client.post(
        "/api/auth/login",
        json={"email": email, "password": "Travel123!"},
    )).status_code == 401
    assert (await client.post(
        "/api/auth/login",
        json={"email": email, "password": "NewTravel456!"},
    )).status_code == 200
    replay = await client.post(
        "/api/auth/reset-password",
        json={"email": email, "otp": otp, "new_password": "AnotherTravel789!"},
    )
    assert replay.status_code == 400


@pytest.mark.asyncio
async def test_password_reset_otp_locks_after_five_failed_attempts(client, monkeypatch):
    await create_user(client, "locked-reset@example.com")
    monkeypatch.setenv("SMTP_EMAIL", "sender@gmail.com")
    monkeypatch.setenv("SMTP_APP_PASSWORD", "test-app-password")
    sent_messages, _ = mock_smtp(monkeypatch)
    await client.post("/api/auth/forgot-password", json={"email": "locked-reset@example.com"})
    assert len(sent_messages) == 1
    for _ in range(5):
        response = await client.post(
            "/api/auth/reset-password",
            json={"email": "locked-reset@example.com", "otp": "000000", "new_password": "NewTravel456!"},
        )
        assert response.status_code == 400

    with SessionLocal() as session:
        reset_record = session.get(PasswordResetOTP, "locked-reset@example.com")
        assert reset_record.attempts == 5

    resent = await client.post("/api/auth/forgot-password", json={"email": "locked-reset@example.com"})
    assert resent.status_code == 200
    assert len(sent_messages) == 1
    blocked = await client.post(
        "/api/auth/reset-password",
        json={"email": "locked-reset@example.com", "otp": extract_otp(sent_messages[0]), "new_password": "NewTravel456!"},
    )
    assert blocked.status_code == 400


@pytest.mark.asyncio
async def test_forgot_password_is_enumeration_safe_and_requires_smtp_credentials(client, monkeypatch):
    monkeypatch.setenv("SMTP_EMAIL", "sender@gmail.com")
    monkeypatch.setenv("SMTP_APP_PASSWORD", "test-app-password")
    sent_messages, _ = mock_smtp(monkeypatch)

    response = await client.post(
        "/api/auth/forgot-password",
        json={"email": "unknown@example.com"},
    )
    assert response.status_code == 200
    assert response.json()["message"] == "If an account exists for that email, a 6-digit verification code has been sent."
    assert sent_messages == []

    for missing_setting in ("SMTP_EMAIL", "SMTP_APP_PASSWORD"):
        monkeypatch.setenv("SMTP_EMAIL", "sender@gmail.com")
        monkeypatch.setenv("SMTP_APP_PASSWORD", "test-app-password")
        monkeypatch.setenv(missing_setting, "")
        unavailable = await client.post(
            "/api/auth/forgot-password",
            json={"email": "unknown@example.com"},
        )
        assert unavailable.status_code == 503
        assert unavailable.json()["detail"] == "Email delivery service is not configured"


@pytest.mark.asyncio
async def test_password_reset_rejects_expired_codes_and_short_passwords(client, monkeypatch):
    await create_user(client, "expired-reset@example.com")
    monkeypatch.setenv("SMTP_EMAIL", "sender@gmail.com")
    monkeypatch.setenv("SMTP_APP_PASSWORD", "test-app-password")
    sent_messages, _ = mock_smtp(monkeypatch)
    await client.post("/api/auth/forgot-password", json={"email": "expired-reset@example.com"})
    otp = extract_otp(sent_messages[0])
    with SessionLocal() as session:
        reset_record = session.get(PasswordResetOTP, "expired-reset@example.com")
        reset_record.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        session.commit()

    short_password = await client.post(
        "/api/auth/reset-password",
        json={"email": "expired-reset@example.com", "otp": otp, "new_password": "Short7!"},
    )
    assert short_password.status_code == 422
    expired = await client.post(
        "/api/auth/reset-password",
        json={"email": "expired-reset@example.com", "otp": otp, "new_password": "NewTravel456!"},
    )
    assert expired.status_code == 400
