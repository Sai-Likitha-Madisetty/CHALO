from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import DateTime, Float

from database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class PasswordResetOTP(Base):
    __tablename__ = "password_reset_otps"

    email: Mapped[str] = mapped_column(String(255), primary_key=True)
    otp_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class Bus(Base):
    __tablename__ = "buses"
    __table_args__ = (
        CheckConstraint(
            "available_seats >= 0 AND available_seats <= total_seats",
            name="ck_buses_available_seats_range",
        ),
        CheckConstraint("total_seats > 0", name="ck_buses_total_seats_positive"),
        CheckConstraint("price_inr >= 0", name="ck_buses_price_nonnegative"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    operator_id: Mapped[str] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    route_name: Mapped[str] = mapped_column(String(180), nullable=False)
    origin: Mapped[str] = mapped_column(String(120), nullable=False)
    destination: Mapped[str] = mapped_column(String(120), nullable=False)
    bus_type: Mapped[str] = mapped_column(String(80), nullable=False)
    departure_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    price_inr: Mapped[float] = mapped_column(Float, nullable=False)
    total_seats: Mapped[int] = mapped_column(Integer, nullable=False)
    available_seats: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    operator: Mapped[User] = relationship()


class Hold(Base):
    __tablename__ = "holds"
    __table_args__ = (
        CheckConstraint("seats_count > 0", name="ck_holds_seats_positive"),
        CheckConstraint(
            "status IN ('ACTIVE', 'CONFIRMED', 'CANCELLED', 'EXPIRED')",
            name="ck_holds_status",
        ),
        Index("ix_holds_bus_status_expiry", "bus_id", "status", "expires_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    bus_id: Mapped[str] = mapped_column(ForeignKey("buses.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    seats_count: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="ACTIVE")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)

    bus: Mapped[Bus] = relationship()
    user: Mapped[User] = relationship()
    seat_assignments: Mapped[list["HoldSeat"]] = relationship(
        back_populates="hold",
        cascade="all, delete-orphan",
        order_by="HoldSeat.seat_index",
    )


class HoldSeat(Base):
    __tablename__ = "hold_seats"
    __table_args__ = (
        UniqueConstraint("hold_id", "seat_index", name="uq_hold_seats_index"),
    )

    hold_id: Mapped[str] = mapped_column(ForeignKey("holds.id"), primary_key=True)
    seat_index: Mapped[int] = mapped_column(Integer, primary_key=True)
    seat_number: Mapped[str] = mapped_column(String(8), nullable=False)

    hold: Mapped[Hold] = relationship(back_populates="seat_assignments")


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("seats_count > 0", name="ck_bookings_seats_positive"),
        CheckConstraint("status IN ('CONFIRMED', 'CANCELLED')", name="ck_bookings_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    hold_id: Mapped[str] = mapped_column(ForeignKey("holds.id"), nullable=False, unique=True)
    bus_id: Mapped[str] = mapped_column(ForeignKey("buses.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    seats_count: Mapped[int] = mapped_column(Integer, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(100), nullable=False, unique=True, index=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="CONFIRMED")
    confirmed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    hold: Mapped[Hold] = relationship()
    bus: Mapped[Bus] = relationship()
    seat_assignments: Mapped[list["BookingSeat"]] = relationship(
        back_populates="booking",
        order_by="BookingSeat.seat_index",
    )
    cancellation: Mapped["BookingCancellation | None"] = relationship(back_populates="booking", uselist=False)
    contact: Mapped["BookingContact | None"] = relationship(back_populates="booking", uselist=False, cascade="all, delete-orphan")
    passengers: Mapped[list["BookingPassenger"]] = relationship(
        back_populates="booking",
        cascade="all, delete-orphan",
        order_by="BookingPassenger.passenger_index",
    )


class BookingSeat(Base):
    __tablename__ = "booking_seats"
    __table_args__ = (
        UniqueConstraint("booking_id", "seat_number", name="uq_booking_seats_number"),
    )

    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), primary_key=True)
    seat_index: Mapped[int] = mapped_column(Integer, primary_key=True)
    seat_number: Mapped[str] = mapped_column(String(8), nullable=False)

    booking: Mapped[Booking] = relationship(back_populates="seat_assignments")


class BookingContact(Base):
    __tablename__ = "booking_contacts"

    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), primary_key=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    mobile: Mapped[str] = mapped_column(String(24), nullable=False)

    booking: Mapped[Booking] = relationship(back_populates="contact")


class BookingPassenger(Base):
    __tablename__ = "booking_passengers"

    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), primary_key=True)
    passenger_index: Mapped[int] = mapped_column(Integer, primary_key=True)
    seat_number: Mapped[str] = mapped_column(String(8), nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    age: Mapped[int] = mapped_column(Integer, nullable=False)
    category: Mapped[str] = mapped_column(String(20), nullable=False)

    booking: Mapped[Booking] = relationship(back_populates="passengers")


class BookingCancellation(Base):
    __tablename__ = "booking_cancellations"

    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), primary_key=True)
    reason: Mapped[str] = mapped_column(String(80), nullable=False)
    fare_paid: Mapped[float] = mapped_column(Float, nullable=False)
    cancellation_fee: Mapped[float] = mapped_column(Float, nullable=False)
    refund_amount: Mapped[float] = mapped_column(Float, nullable=False)
    cancelled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    booking: Mapped[Booking] = relationship(back_populates="cancellation")
