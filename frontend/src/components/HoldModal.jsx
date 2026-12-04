import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  TicketCheck,
  X,
} from "lucide-react";
import { formatPnr, getArrivalTime, getRouteDuration, getTime, getTravelDate, seatLabel } from "../bookingUtils.js";
import { getErrorMessage } from "../api.js";
import "./SeatLayouts.css";

const currency = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const PROMO_CODES = new Set(["STUDENT10", "FIRSTCHALO", "WEEKEND20"]);
const WEEKEND_PROMO_ERROR = "WEEKEND20 is only valid for trips departing Saturday or Sunday in India Standard Time.";

function roundMoney(amount) {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

function isWeekendDepartureInIndia(departureTime) {
  const date = new Date(departureTime);
  if (Number.isNaN(date.getTime())) return false;
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
  }).format(date);
  return weekday === "Sat" || weekday === "Sun";
}

function getPromoDiscount(code, price, seatCount, departureTime) {
  const baseFare = price * seatCount;
  if (code === "STUDENT10") {
    const discountedPrice = roundMoney(price * 0.9);
    return seatCount * (price - discountedPrice);
  }
  if (code === "FIRSTCHALO") return Math.min(baseFare, 150);
  if (code === "WEEKEND20" && isWeekendDepartureInIndia(departureTime)) {
    return Math.min(baseFare, 200, roundMoney(baseFare * 0.15));
  }
  return 0;
}

function getRemainingSeconds(expiresAt) {
  if (!expiresAt) return 0;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
}

function money(amount) {
  return `₹${currency.format(Number(amount) || 0)}`;
}

function hasAcademicEmail(email) {
  const normalized = String(email || "").trim().toLowerCase();
  const separator = normalized.lastIndexOf("@");
  if (separator <= 0) return false;
  const domain = normalized.slice(separator + 1);
  const genericProviders = new Set([
    "gmail.com",
    "googlemail.com",
    "yahoo.com",
    "yahoo.co.in",
    "outlook.com",
    "outlook.live.com",
    "hotmail.com",
    "hotmail.co.uk",
  ]);
  return !genericProviders.has(domain)
    && [".edu", ".ac.in", ".edu.in", ".res.in"].some((suffix) => domain.endsWith(suffix));
}

function isValidCollegeName(name) {
  const normalized = name.trim();
  const letters = normalized.match(/[A-Za-z]/g) || [];
  return /^[A-Za-z][A-Za-z .&'()-]{2,179}$/.test(normalized)
    && letters.length >= 4
    && /[aeiou]/i.test(normalized);
}

function isValidStudentId(value) {
  return /^(?=.*[a-z])(?=.*\d)[a-z\d]{6,15}$/i.test(value.trim());
}

function createPassenger(name = "") {
  return { full_name: name, age: "", category: "General" };
}

function sanitizeMobile(value) {
  return value.replace(/\D/g, "").slice(0, 10);
}

function isValidMobile(value) {
  return /^[6-9]\d{9}$/.test(value) && !/^(\d)\1{9}$/.test(value);
}

function isValidAge(value) {
  return /^\d{1,3}$/.test(String(value)) && Number(value) >= 1 && Number(value) <= 150;
}

function SeatDeck({ title, seats, selectedSeats, soldSeats, heldSeats, onToggle, price, layout }) {
  const sleeperLayout = layout === "sleeper";
  const semiSleeperLayout = layout === "semi-sleeper";
  function renderSeat(seat) {
    const isSold = soldSeats.has(seat.label);
    const isHeld = heldSeats.has(seat.label);
    const isSelected = selectedSeats.includes(seat.label);
    const status = isSold ? "sold" : isHeld ? "held" : isSelected ? "selected" : "available";
    const statusLabel = isSold ? "Sold" : isHeld ? "Held" : isSelected ? "Selected" : money(price);

    return (
      <button
        key={seat.label}
        type="button"
        className={`seat-tile ${status} ${sleeperLayout ? "sleeper-berth" : semiSleeperLayout ? "semi-sleeper-seat" : "chair-seat"}`}
        disabled={isSold || isHeld}
        aria-pressed={isSelected}
        aria-label={`${seat.label}, ${statusLabel}`}
        onClick={() => onToggle(seat.label)}
      >
        {sleeperLayout && <i className="seat-berth-pillow" aria-hidden="true" />}
        {semiSleeperLayout && <i className="seat-footrest" aria-hidden="true" />}
        <span>{seat.label}</span>
        <small>{statusLabel}</small>
      </button>
    );
  }

  const rows = [];
  const rowSize = sleeperLayout ? 2 : 4;
  for (let index = 0; index < seats.length; index += rowSize) {
    rows.push(seats.slice(index, index + rowSize));
  }

  return (
    <section className="seat-deck">
      <div className="seat-deck-heading">
        <strong>{title}</strong>
        <span>{seats.length} seats</span>
      </div>
      {seats.length ? (
        <>
          {!sleeperLayout && <div className="seat-driver"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="2" /><path d="M12 14v6m-2-9-5-3m9 3 5-3" /></svg>DRIVER</div>}
          <div className={`seat-grid ${sleeperLayout ? "sleeper-seat-grid" : "seater-seat-grid"}`}>
            {rows.map((row, rowIndex) => (
              <div className="seat-row" key={`${title}-${rowIndex}`}>
                {sleeperLayout
                  ? <>{row.map(renderSeat)}{row.length === 1 && <span className="seat-empty" key={`${rowIndex}-sleeper-empty`} />}</>
                  : <>{[0, 1].map((column) => row[column]
                    ? renderSeat(row[column])
                    : <span className="seat-empty" key={`${rowIndex}-left-${column}`} />)}
                    <span className="seat-aisle" aria-hidden="true" />
                    {[2, 3].map((column) => row[column]
                      ? renderSeat(row[column])
                      : <span className="seat-empty" key={`${rowIndex}-right-${column}`} />)}</>}
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="seat-deck-empty">No seats on this deck.</p>
      )}
    </section>
  );
}

export default function HoldModal({
  bus,
  user,
  promoCode,
  firstRideEligibilityKnown = false,
  firstRideEligible = false,
  onApplyPromo,
  onClose,
  onCreateHold,
  onConfirm,
  onCancel,
  onResetStudentVerification,
  notify,
}) {
  const existingHold = bus.activeHold || null;
  const [selectedSeats, setSelectedSeats] = useState(() => existingHold?.seat_numbers || []);
  const [hold, setHold] = useState(existingHold);
  const [stage, setStage] = useState(existingHold ? "passengers" : "seats");
  const [remaining, setRemaining] = useState(() => getRemainingSeconds(existingHold?.expires_at));
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(null);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [promoInput, setPromoInput] = useState(() => promoCode || "");
  const [promoError, setPromoError] = useState("");
  const [collegeName, setCollegeName] = useState("");
  const [studentId, setStudentId] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [studentConfirmed, setStudentConfirmed] = useState(false);
  const [resettingStudent, setResettingStudent] = useState(false);
  const [contact, setContact] = useState(() => ({
    email: user?.email || "",
    mobile: user?.mobile || "",
  }));
  const [passengers, setPassengers] = useState(() => Object.fromEntries(
    (existingHold?.seat_numbers || []).map((seat, index) => [
      seat,
      createPassenger(index === 0 ? user?.name || "" : ""),
    ]),
  ));
  const expiryNotified = useRef(false);
  const [idempotencyKey] = useState(
    () => window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,
  );

  const totalSeats = Math.max(0, Number(bus.total_seats) || 0);
  const busType = (bus.bus_type || "").toLowerCase();
  const semiSleeperLayout = busType.includes("semi") && busType.includes("sleeper");
  const sleeperLayout = busType.includes("sleeper") && !semiSleeperLayout;
  const lowerCount = sleeperLayout ? Math.ceil(totalSeats / 2) : 0;
  const allSeats = useMemo(
    () => Array.from({ length: totalSeats }, (_, index) => ({
      label: seatLabel(index),
      index,
    })),
    [totalSeats, lowerCount],
  );
  const lowerSeats = allSeats.slice(0, lowerCount);
  const upperSeats = allSeats.slice(lowerCount);
  const seatOrder = new Map(allSeats.map((seat) => [seat.label, seat.index]));
  const sortedSelectedSeats = [...selectedSeats].sort(
    (first, second) => (seatOrder.get(first) ?? Number.MAX_SAFE_INTEGER)
      - (seatOrder.get(second) ?? Number.MAX_SAFE_INTEGER),
  );
  const studentEmailVerified = hasAcademicEmail(contact.email) || hasAcademicEmail(user?.email);
  const studentFormVerified = Boolean(
    isValidCollegeName(collegeName)
    && isValidStudentId(studentId)
    && Number(graduationYear) >= 2025
    && Number(graduationYear) <= 2030
    && studentConfirmed,
  );
  const studentVerified = Boolean(user?.student_verified || studentEmailVerified || studentFormVerified);
  const firstRidePromoBlocked = promoCode === "FIRSTCHALO" && (!firstRideEligibilityKnown || !firstRideEligible);
  const weekendPromoBlocked = promoCode === "WEEKEND20" && !isWeekendDepartureInIndia(bus.departure_time);
  const appliedPromoCode = (promoCode === "STUDENT10" && !studentVerified)
    || firstRidePromoBlocked
    || weekendPromoBlocked
    ? ""
    : promoCode;
  const showStudentVerification = promoCode === "STUDENT10"
    || promoInput.trim().toUpperCase() === "STUDENT10";
  const price = Number(bus.price_inr ?? bus.price) || 0;
  const baseFare = sortedSelectedSeats.length * price;
  const discountSavings = getPromoDiscount(appliedPromoCode, price, sortedSelectedSeats.length, bus.departure_time);
  const totalFare = Math.max(0, baseFare - discountSavings);
  const soldSeats = new Set(bus.sold_seats || []);
  const heldSeats = new Set(bus.held_seats || []);
  const routeName = bus.route_name || `${bus.origin || "Origin"} → ${bus.destination || "Destination"}`;
  const busName = bus.bus_name || bus.name || bus.bus_type || "Express coach";
  const busCode = bus.bus_number || String(bus.id || "").slice(-6).toUpperCase();
  const busLabel = [busName, busCode ? `#${busCode}` : ""].filter(Boolean).join(" · ");
  const departure = getTime(bus.departure_time);
  const arrival = getArrivalTime(bus.departure_time, getRouteDuration(bus));
  const duration = getRouteDuration(bus);
  const durationLabel = `${duration.hours}h${duration.minutes ? ` ${duration.minutes}m` : ""}`;
  const travelDate = getTravelDate(bus.departure_time);
  const timerValue = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;

  useEffect(() => {
    if (!hold || stage === "confirmed" || stage === "expired") return undefined;
    const updateRemaining = () => setRemaining(getRemainingSeconds(hold.expires_at));
    updateRemaining();
    const interval = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(interval);
  }, [hold, stage]);

  useEffect(() => {
    if (!hold || remaining > 0 || stage === "expired" || stage === "confirmed") return;
    setStage("expired");
    setError("Your seat hold has expired. No booking was made.");
    if (!expiryNotified.current) {
      expiryNotified.current = true;
      notify?.("Your seat hold expired. Please select seats again.", "error");
    }
  }, [hold, remaining, stage, notify]);

  function toggleSeat(seat) {
    setError("");
    setFieldErrors({});
    if (selectedSeats.includes(seat)) {
      setSelectedSeats(selectedSeats.filter((value) => value !== seat));
      setPassengers((previous) => {
        const next = { ...previous };
        delete next[seat];
        return next;
      });
      return;
    }

    const maxSeats = Math.min(6, Math.max(0, Number(bus.available_seats) || 0));
    if (selectedSeats.length >= maxSeats) {
      setError(`You can select up to ${maxSeats} available seat${maxSeats === 1 ? "" : "s"} for this trip.`);
      return;
    }

    setPassengers((previous) => ({
      ...previous,
      [seat]: createPassenger(selectedSeats.length === 0 ? user?.name || "" : ""),
    }));
    setSelectedSeats([...selectedSeats, seat]);
  }

  function updateContact(field, value) {
    setContact((current) => ({ ...current, [field]: value }));
    setPromoError("");
    setFieldErrors((current) => ({
      ...current,
      [field]: field === "mobile" && !isValidMobile(value) ? "Invalid mobile number" : "",
    }));
  }

  function applyPromo(code = promoInput) {
    const normalizedCode = code.trim().toUpperCase();
    if (!PROMO_CODES.has(normalizedCode)) {
      setPromoError("Enter STUDENT10, FIRSTCHALO, or WEEKEND20.");
      return;
    }
    if (normalizedCode === "WEEKEND20" && !isWeekendDepartureInIndia(bus.departure_time)) {
      setPromoInput(normalizedCode);
      setPromoError(WEEKEND_PROMO_ERROR);
      return;
    }
    if (normalizedCode === "FIRSTCHALO") {
      if (!firstRideEligibilityKnown) {
        setPromoError("Sign in and load your confirmed booking history before applying FIRSTCHALO.");
        return;
      }
      if (!firstRideEligible) {
        setPromoError("FIRSTCHALO is valid only on your first confirmed ride.");
        return;
      }
    }
    if (normalizedCode === "STUDENT10" && !studentVerified) {
      setPromoInput(normalizedCode);
      setPromoError("Use an academic email or enter a valid college name, 6–15 character student ID, graduation year (2025–2030), and confirm your ID.");
      return;
    }
    setPromoError("");
    setPromoInput(normalizedCode);
    onApplyPromo(normalizedCode);
  }

  function removePromo() {
    setPromoError("");
    setPromoInput("");
    onApplyPromo("");
  }

  async function resetStudentVerification() {
    setResettingStudent(true);
    setPromoError("");
    try {
      if (user?.student_verified) await onResetStudentVerification();
      setCollegeName("");
      setStudentId("");
      setGraduationYear("");
      setStudentConfirmed(false);
      setPromoInput("STUDENT10");
    } catch (resetError) {
      setPromoError(getErrorMessage(resetError));
    } finally {
      setResettingStudent(false);
    }
  }

  function updatePassenger(seat, field, value) {
    setPassengers((current) => ({
      ...current,
      [seat]: { ...current[seat], [field]: value },
    }));
    setFieldErrors((current) => ({
      ...current,
      [`${seat}-${field}`]: field === "age" && !isValidAge(value)
        ? "Age must be a whole number from 1 to 150."
        : "",
    }));
  }

  async function createHold() {
    if (!sortedSelectedSeats.length) {
      setError("Choose at least one available seat to continue.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await onCreateHold(bus, sortedSelectedSeats);
      if (!result?.expires_at) {
        setError("We couldn't start your seat hold. Please try again.");
        return;
      }
      setHold(result);
      setRemaining(getRemainingSeconds(result.expires_at));
      setStage("passengers");
    } catch (holdError) {
      setError(getErrorMessage(holdError));
    } finally {
      setBusy(false);
    }
  }

  function continueToReview() {
    const errors = {};
    const email = contact.email.trim();
    const digits = contact.mobile.replace(/\D/g, "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = "Enter a valid email address.";
    }
    if (!isValidMobile(digits)) {
      errors.mobile = "Invalid mobile number";
    }
    for (const seat of sortedSelectedSeats) {
      const passenger = passengers[seat] || createPassenger();
      if (!passenger.full_name.trim()) errors[`${seat}-full_name`] = "Enter the passenger's full name.";
      if (!isValidAge(passenger.age)) {
        errors[`${seat}-age`] = "Age must be a whole number from 1 to 150.";
      }
    }

    setFieldErrors(errors);
    setError("");
    if (Object.keys(errors).length) return;
    setStage("review");
  }

  async function confirmBooking() {
    if (!hold || remaining <= 0) {
      setStage("expired");
      setError("Your seat hold has expired. Please select seats again.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const booking = await onConfirm(hold.id, idempotencyKey, {
        ...(appliedPromoCode ? { promo_code: appliedPromoCode } : {}),
        ...(appliedPromoCode === "STUDENT10" && studentFormVerified
          ? {
            student_college_name: collegeName.trim(),
            student_id: studentId.trim(),
            student_graduation_year: Number(graduationYear),
            student_enrollment_confirmed: true,
          }
          : {}),
        contact_email: contact.email.trim(),
        contact_mobile: `${contact.mobile.trim().startsWith("+") ? "+" : ""}${contact.mobile.replace(/\D/g, "")}`,
        passengers: sortedSelectedSeats.map((seat) => ({
          seat_number: seat,
          full_name: passengers[seat].full_name.trim(),
          age: Number(passengers[seat].age),
          category: passengers[seat].category,
        })),
      });
      if (!booking) {
        setError("We couldn't confirm your booking. Please try again.");
        return;
      }
      setConfirmed(booking);
      setStage("confirmed");
    } catch (confirmationError) {
      if (confirmationError?.response?.status === 410) {
        setStage("expired");
      }
      setError(getErrorMessage(confirmationError));
    } finally {
      setBusy(false);
    }
  }

  async function releaseHold() {
    if (!hold) {
      onClose();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await onCancel(hold.id);
      if (!result) setError("We couldn't release this hold. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function closeOnBackdrop(event) {
    if (event.target === event.currentTarget && !busy) onClose();
  }

  const progress = ["seats", "passengers", "review"];
  const currentProgress = stage === "expired" || stage === "confirmed" ? 3 : progress.indexOf(stage);
  const ticketReference = confirmed ? formatPnr(confirmed) : "";

  return (
    <div className="modal-backdrop booking-overlay" onMouseDown={closeOnBackdrop}>
      <section
        className="modal-card booking-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-title"
      >
        <button className="modal-close" type="button" onClick={onClose} aria-label="Close booking" disabled={busy}>
          <X size={18} />
        </button>

        <div className="booking-progress" aria-label="Booking steps">
          {["Seats", "Passengers", "Review"].map((label, index) => (
            <div className={`booking-progress-step ${currentProgress >= index ? "active" : ""}`} key={label}>
              <span>{index + 1}</span>{label}
            </div>
          ))}
        </div>

        {stage === "seats" && (
          <>
            <header className="hold-modal-header">
              <span className="eyebrow">BOOK YOUR SEAT</span>
              <h2 id="booking-title">{routeName}</h2>
              <p>{travelDate} <span>·</span> {departure} – {arrival} <span>·</span> {durationLabel}</p>
            </header>
            <div className="booking-scroll-content">
              {sleeperLayout
                ? <div className="seat-decks sleeper-seat-decks">
                  <SeatDeck title="Lower Deck" seats={lowerSeats} selectedSeats={selectedSeats} soldSeats={soldSeats} heldSeats={heldSeats} onToggle={toggleSeat} price={price} layout="sleeper" />
                  <SeatDeck title="Upper Deck" seats={upperSeats} selectedSeats={selectedSeats} soldSeats={soldSeats} heldSeats={heldSeats} onToggle={toggleSeat} price={price} layout="sleeper" />
                </div>
                : <SeatDeck title={semiSleeperLayout ? "Reclining coach seating" : "Coach seating"} seats={allSeats} selectedSeats={selectedSeats} soldSeats={soldSeats} heldSeats={heldSeats} onToggle={toggleSeat} price={price} layout={semiSleeperLayout ? "semi-sleeper" : "seater"} />}
              <div className="seat-legend">
                <span><i className="available-dot" />Available</span>
                <span><i className="selected-dot" />Selected</span>
                <span><i className="held-dot" />Held</span>
                <span><i className="sold-dot" />Sold</span>
              </div>
              <div className="seat-selection-summary">
                <div><span>Selected seats</span><strong>{sortedSelectedSeats.length ? sortedSelectedSeats.join(", ") : "None yet"}</strong></div>
                <div><span>Ticket total</span><strong>{money(baseFare)}</strong></div>
                {appliedPromoCode && <div className="student-fare-saving"><span>{appliedPromoCode} · discount</span><strong>−{money(discountSavings)}</strong></div>}
                <div><span>Total payable</span><strong>{money(totalFare)}</strong></div>
              </div>
              <button type="button" className={`booking-student-pass ${appliedPromoCode === "STUDENT10" ? "applied" : ""}`} onClick={() => appliedPromoCode === "STUDENT10" ? removePromo() : applyPromo("STUDENT10")}>
                {appliedPromoCode === "STUDENT10" ? "Student Pass applied · Remove" : "Apply Student Pass (STUDENT10) · Save 10%"}
              </button>
              {promoError && <p className="promo-error" role="alert">{promoError}</p>}
              {error && <div className="booking-error" role="alert">{error}</div>}
            </div>
            <footer className="booking-actions">
              <span className="fare-caption">{money(price)} per seat</span>
              <button className="button button-primary" type="button" disabled={busy || !selectedSeats.length} onClick={createHold}>
                {busy ? "Holding seats..." : "Continue"} {!busy && <ArrowRight size={16} />}
              </button>
            </footer>
          </>
        )}

        {stage === "passengers" && (
          <>
            <header className="hold-modal-header compact-header">
              <span className="eyebrow">STEP 2 OF 3</span>
              <h2 id="booking-title">Passenger details</h2>
              <p>{routeName} <span>·</span> {sortedSelectedSeats.join(", ")}</p>
              {hold && <div className={`hold-countdown ${remaining < 30 ? "urgent" : ""}`}><Clock3 size={15} /> Seats held for <strong className="mono">{timerValue}</strong></div>}
            </header>
            <div className="booking-scroll-content passenger-scroll">
              <section className="booking-form-section">
                <h3>Where should we send your ticket?</h3>
                <div className="contact-fields">
                  <label className="booking-field">
                    <span>Email address</span>
                    <input type="email" autoComplete="email" value={contact.email} onChange={(event) => updateContact("email", event.target.value)} placeholder="you@example.com" aria-invalid={Boolean(fieldErrors.email)} />
                    {fieldErrors.email && <small className="field-error">{fieldErrors.email}</small>}
                  </label>
                  <label className="booking-field">
                    <span>Mobile number</span>
                    <input type="tel" inputMode="numeric" autoComplete="tel" maxLength={10} value={contact.mobile} onChange={(event) => updateContact("mobile", sanitizeMobile(event.target.value))} placeholder="10-digit mobile number" aria-invalid={Boolean(fieldErrors.mobile)} />
                    {fieldErrors.mobile && <small className="field-error">{fieldErrors.mobile}</small>}
                  </label>
                </div>
              </section>
              {sortedSelectedSeats.map((seat, index) => (
                <section className="booking-form-section passenger-form" key={seat}>
                  <div className="passenger-heading"><span className="passenger-seat-badge">{seat}</span><div><h3>Passenger {index + 1}</h3><span>Seat {seat}</span></div></div>
                  <div className="passenger-fields">
                    <label className="booking-field passenger-name-field">
                      <span>Full name</span>
                      <input value={passengers[seat]?.full_name || ""} onChange={(event) => updatePassenger(seat, "full_name", event.target.value)} placeholder="As shown on ID" autoComplete="name" aria-invalid={Boolean(fieldErrors[`${seat}-full_name`])} />
                      {fieldErrors[`${seat}-full_name`] && <small className="field-error">{fieldErrors[`${seat}-full_name`]}</small>}
                    </label>
                    <label className="booking-field passenger-age-field">
                      <span>Age</span>
                      <input type="text" inputMode="numeric" pattern="[0-9]{1,3}" maxLength={3} value={passengers[seat]?.age || ""} onChange={(event) => updatePassenger(seat, "age", event.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="Age" aria-invalid={Boolean(fieldErrors[`${seat}-age`])} />
                      {fieldErrors[`${seat}-age`] && <small className="field-error">{fieldErrors[`${seat}-age`]}</small>}
                    </label>
                    <label className="booking-field passenger-category-field">
                      <span>Category</span>
                      <select value={passengers[seat]?.category || "General"} onChange={(event) => updatePassenger(seat, "category", event.target.value)}>
                        <option>General</option>
                        <option>Female</option>
                        <option>Senior</option>
                      </select>
                    </label>
                  </div>
                </section>
              ))}
              {error && <div className="booking-error" role="alert">{error}</div>}
            </div>
            <footer className="booking-actions booking-actions-split">
              <button className="button button-quiet" type="button" disabled={busy} onClick={releaseHold}>Release hold</button>
              <button className="button button-primary" type="button" disabled={busy || remaining <= 0} onClick={continueToReview}>
                Review booking <ArrowRight size={16} />
              </button>
            </footer>
          </>
        )}

        {stage === "review" && (
          <>
            <header className="hold-modal-header compact-header">
              <span className="eyebrow">STEP 3 OF 3</span>
              <h2 id="booking-title">Review your booking</h2>
              <p>Check the details before confirming your seats.</p>
              {hold && <div className={`hold-countdown ${remaining < 30 ? "urgent" : ""}`}><Clock3 size={15} /> Hold expires in <strong className="mono">{timerValue}</strong></div>}
            </header>
            <div className="booking-scroll-content review-scroll">
              <div className="review-route-card">
                <div><span>ROUTE</span><strong>{routeName}</strong></div>
                <div><span>TRAVEL</span><strong>{travelDate}</strong></div>
                <div><span>DEPARTURE</span><strong>{departure} <small>→ {arrival}</small></strong></div>
                <div><span>BUS</span><strong>{busLabel}</strong></div>
              </div>
              <section className="review-section">
                <div className="review-section-heading"><h3>Seats & fare</h3><button type="button" className="text-button" onClick={() => setStage("passengers")}>Edit details</button></div>
                {sortedSelectedSeats.map((seat) => (
                  <div className="fare-line" key={seat}><span>Seat {seat}</span><span>{money(price)}</span></div>
                ))}
                {appliedPromoCode && <div className="promo-applied-badge"><CheckCircle2 size={14} /><span>{appliedPromoCode} applied — Saved {money(discountSavings)}</span><button type="button" onClick={removePromo}>Remove</button></div>}
                {promoCode === "STUDENT10" && !studentVerified && <div className="promo-verification-pending"><span>STUDENT10 selected · verification required to apply</span><button type="button" onClick={removePromo}>Remove</button></div>}
                {promoCode === "FIRSTCHALO" && firstRidePromoBlocked && <div className="promo-verification-pending"><span>{firstRideEligibilityKnown ? "FIRSTCHALO is valid only on your first confirmed ride." : "Checking your booking history before applying FIRSTCHALO."}</span><button type="button" onClick={removePromo}>Remove</button></div>}
                {weekendPromoBlocked && <div className="promo-verification-pending"><span>{WEEKEND_PROMO_ERROR}</span><button type="button" onClick={removePromo}>Remove</button></div>}
                <div className="fare-line"><span>Original fare</span><span>{money(baseFare)}</span></div>
                {appliedPromoCode && <div className="fare-line promo-discount-line"><span>Discount · {appliedPromoCode}</span><span>−{money(discountSavings)}</span></div>}
                <div className="fare-total"><span>Total payable</span><strong>{money(totalFare)}</strong></div>
                <form className="promo-entry" onSubmit={(event) => { event.preventDefault(); applyPromo(); }}>
                  <label className="visually-hidden" htmlFor="booking-promo-code">Promo code</label>
                  <input id="booking-promo-code" value={promoInput} onChange={(event) => { setPromoInput(event.target.value); setPromoError(""); }} placeholder="Enter promo code" autoComplete="off" />
                  <button type="submit" className="promo-apply-button">Apply</button>
                </form>
                <button type="button" className="promo-quick-chip" onClick={() => applyPromo("STUDENT10")}>
                  Apply STUDENT10 (10% OFF)
                </button>
                {studentVerified && <div className="student-verified-badge" role="status"><CheckCircle2 size={14} /> Student verified</div>}
                {showStudentVerification && <div className="student-verification-fields">
                  <strong>Student verification</strong>
                  {studentVerified
                    ? <>
                      <p className="student-email-verified">Student Pass verification is complete for this account.</p>
                      <button type="button" className="student-verification-reset" disabled={resettingStudent} onClick={resetStudentVerification}>{resettingStudent ? "Resetting…" : "Reset / Re-verify"}</button>
                    </>
                    : <>
                      <p>Use an academic email (.edu, .ac.in, .edu.in, or .res.in), or verify your college ID below.</p>
                      <label>College / University Name<input value={collegeName} onChange={(event) => { setCollegeName(event.target.value); setPromoError(""); }} autoComplete="organization" /></label>
                      <label>Student Roll / ID Number<input value={studentId} onChange={(event) => { setStudentId(event.target.value); setPromoError(""); }} placeholder="6–15 letters and numbers" autoComplete="off" /></label>
                      <label>Graduation Year<select value={graduationYear} onChange={(event) => { setGraduationYear(event.target.value); setPromoError(""); }}><option value="">Select year</option>{[2025, 2026, 2027, 2028, 2029, 2030].map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
                      <label className="student-confirmation"><input type="checkbox" checked={studentConfirmed} onChange={(event) => { setStudentConfirmed(event.target.checked); setPromoError(""); }} /><span>I confirm I am an enrolled college student</span></label>
                    </>}
                </div>}
                {promoError && <p className="promo-error" role="alert">{promoError}</p>}
              </section>
              <section className="review-section review-passengers">
                <h3>Contact & passengers</h3>
                <p>{contact.email} <span>·</span> {contact.mobile}</p>
                {sortedSelectedSeats.map((seat) => (
                  <div className="review-passenger" key={seat}><span>{seat}</span><strong>{passengers[seat]?.full_name}</strong><small>{passengers[seat]?.age} yrs · {passengers[seat]?.category}</small></div>
                ))}
              </section>
              <div className="demo-payment-note"><ShieldCheck size={17} /><span><strong>Secure booking</strong><small>This demo confirms your reservation directly. No payment method will be charged.</small></span></div>
              {error && <div className="booking-error" role="alert">{error}</div>}
            </div>
            <footer className="booking-actions booking-actions-split">
              <button className="button button-quiet" type="button" disabled={busy} onClick={() => setStage("passengers")}><ArrowLeft size={16} /> Back</button>
              <button className="button button-primary confirm-booking-button" type="button" disabled={busy || remaining <= 0} onClick={confirmBooking}>
                {busy ? <><span className="button-spinner" /> Confirming...</> : <>Confirm & book · {money(totalFare)} <CheckCircle2 size={17} /></>}
              </button>
            </footer>
          </>
        )}

        {stage === "confirmed" && confirmed && (
          <div className="booking-result">
            <div className="booking-result-icon"><TicketCheck size={30} /></div>
            <span className="eyebrow">BOOKING CONFIRMED</span>
            <h2 id="booking-title">You're all set!</h2>
            <p className="booking-result-reference">Ticket ID <strong>{ticketReference}</strong></p>
            <div className="confirmed-ticket">
              <div><span>ROUTE</span><strong>{routeName}</strong></div>
              <div className="confirmed-ticket-grid">
                <div><span>TRAVEL DATE</span><strong>{travelDate}</strong></div>
                <div><span>DEPARTURE</span><strong>{departure}</strong></div>
                <div><span>ARRIVAL</span><strong>{arrival}</strong></div>
                <div><span>BUS</span><strong>{busLabel}</strong></div>
              </div>
              <div className="confirmed-ticket-seats"><span>SEATS</span><strong>{sortedSelectedSeats.join(", ")}</strong></div>
              <div className="confirmed-ticket-total"><span>Total fare</span><strong>{money(confirmed.total_fare ?? totalFare)}</strong></div>
            </div>
            <p className="confirmation-delivery"><Check size={15} /> Ticket details are saved to your bookings.</p>
            <button type="button" className="button button-primary booking-done-button" onClick={onClose}>Done</button>
          </div>
        )}

        {stage === "expired" && (
          <div className="booking-result booking-expired">
            <div className="booking-result-icon"><Clock3 size={28} /></div>
            <span className="eyebrow">HOLD EXPIRED</span>
            <h2 id="booking-title">Seats released</h2>
            <p>{error || "Your seat hold has expired. No booking was made."}</p>
            <button type="button" className="button button-primary booking-done-button" onClick={onClose}>Close</button>
          </div>
        )}
      </section>
    </div>
  );
}
