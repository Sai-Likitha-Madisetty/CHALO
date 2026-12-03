from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints


class UserCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    email: EmailStr
    password: Annotated[str, StringConstraints(min_length=6, max_length=128)]
    role: Literal["customer", "operator"] = "customer"
    company_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)] | None = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class AssistantAskRequest(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    role: Literal["customer", "operator"]


class AssistantAnswerOut(BaseModel):
    answer: str
    engine: Literal["faq", "gemini"]
    suggestions: list[str] | None = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class PasswordResetComplete(BaseModel):
    email: EmailStr
    otp: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]
    new_password: Annotated[str, StringConstraints(min_length=8, max_length=128)]


class UserOut(BaseModel):
    id: str
    name: str
    email: EmailStr
    role: Literal["customer", "operator"] = "customer"
    company_name: str | None = None
    student_verified: bool = False

    model_config = ConfigDict(from_attributes=True)


class AuthResponse(BaseModel):
    access_token: str
    token: str
    token_type: str = "bearer"
    user: UserOut


class BusCreate(BaseModel):
    route_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=180)]
    origin: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    destination: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    bus_type: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
    departure_time: datetime
    arrival_time: datetime | None = None
    bus_number: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=20)] | None = None
    operator_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)] | None = None
    price_inr: Annotated[float, Field(gt=0, le=1_000_000)]
    total_seats: Annotated[int, Field(gt=0, le=200)]


class BusOut(BaseModel):
    id: str
    operator_id: str | None = None
    operator_name: str
    bus_number: str | None = None
    route_name: str
    origin: str
    destination: str
    bus_type: str
    departure_time: datetime
    arrival_time: datetime | None = None
    status: Literal["scheduled", "cancelled"] = "scheduled"
    price_inr: float
    total_seats: int
    available_seats: int
    created_at: datetime
    sold_seats: list[str] = Field(default_factory=list)
    held_seats: list[str] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class OperatorBusOut(BusOut):
    booked_seats: int
    confirmed_bookings: int
    held_seats: int
    held_seat_numbers: list[str] = Field(default_factory=list)
    available_seats: int
    revenue: float
    average_rating: float | None = None
    feedback_count: int = 0


class BusUpdate(BaseModel):
    route_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=180)] | None = None
    origin: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)] | None = None
    destination: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)] | None = None
    bus_type: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)] | None = None
    departure_time: datetime | None = None
    arrival_time: datetime | None = None
    bus_number: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=20)] | None = None
    operator_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)] | None = None
    price_inr: Annotated[float, Field(gt=0, le=1_000_000)] | None = None
    status: Literal["scheduled", "cancelled"] | None = None


class ManifestSeatOut(BaseModel):
    seat_number: str
    status: Literal["booked", "held", "available"]
    passenger_name: str | None = None
    passenger_email: EmailStr | None = None
    booking_reference: str | None = None
    hold_reference: str | None = None
    hold_expires_at: datetime | None = None


class HoldCreate(BaseModel):
    seats_count: Annotated[int, Field(gt=0, le=200)]
    seat_numbers: list[Annotated[str, StringConstraints(pattern=r"^[A-Z]{1,3}[1-4]$")]] | None = None


class HoldOut(BaseModel):
    id: str
    bus_id: str
    user_id: str
    seats_count: int
    status: str
    created_at: datetime
    expires_at: datetime
    route_name: str
    origin: str
    destination: str
    seat_numbers: list[str] = Field(default_factory=list)


class PassengerDetails(BaseModel):
    seat_number: Annotated[str, StringConstraints(pattern=r"^[A-Z]{1,3}[1-4]$")]
    full_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    age: Annotated[int, Field(ge=1, le=120)]
    category: Literal["General", "Female", "Senior"]


class ConfirmRequest(BaseModel):
    idempotency_key: Annotated[str | None, StringConstraints(min_length=1, max_length=100)] = None
    promo_code: Literal["STUDENT10", "FIRSTCHALO", "WEEKEND20"] | None = None
    student_college_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=4, max_length=180)] | None = None
    student_id: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9]{6,15}$")] | None = None
    student_graduation_year: int | None = Field(default=None, ge=2025, le=2030)
    student_enrollment_confirmed: bool = False
    contact_email: EmailStr | None = None
    contact_mobile: Annotated[str, StringConstraints(pattern=r"^\+?[0-9]{8,15}$")] | None = None
    passengers: list[PassengerDetails] | None = None


class CancelBookingRequest(BaseModel):
    reason: Literal["Change of plans", "Booked by mistake", "Found another bus"]


class RideFeedbackRequest(BaseModel):
    took_ride: bool
    rating: int | None = Field(default=None, ge=1, le=5)
    highlights: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]] | None = None
    no_show_reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)] | None = None
    comment: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] | None = None


class RideFeedbackOut(BaseModel):
    took_ride: bool
    rating: int | None = None
    highlights: list[str] | None = None
    no_show_reason: str | None = None
    comment: str | None = None
    created_at: datetime


class BookingOut(BaseModel):
    id: str
    hold_id: str
    bus_id: str
    user_id: str
    seats_count: int
    idempotency_key: str
    status: str
    confirmed_at: datetime
    bus_status: Literal["scheduled", "cancelled"]
    origin: str
    destination: str
    route_name: str
    bus_type: str
    departure_time: datetime
    total_fare: float
    seat_numbers: list[str]
    contact_email: EmailStr | None = None
    contact_mobile: str | None = None
    passengers: list[PassengerDetails] = Field(default_factory=list)
    cancellation_reason: str | None = None
    cancelled_by_operator: bool = False
    cancellation_fee: float | None = None
    refund_amount: float | None = None
    cancelled_at: datetime | None = None
    feedback: RideFeedbackOut | None = None


class BookingCancellationOut(BaseModel):
    id: str
    status: str
    available_seats: int
    seat_numbers: list[str]
    fare_paid: float
    cancellation_fee: float
    refund_amount: float
    reason: str
    cancelled_at: datetime


class AuditOut(BaseModel):
    total_seats: int
    available_seats: int
    active_holds_seats: int
    confirmed_seats: int
    is_balanced: bool
