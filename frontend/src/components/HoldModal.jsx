import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BusFront,
  Check,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  TicketCheck,
  X,
} from "lucide-react";
import { formatPnr, getArrivalTime, getRouteDuration, getTime, getTravelDate, seatLabel } from "../bookingUtils.js";
import { getErrorMessage } from "../api.js";

const currency = new Intl.NumberFormat("en-IN");

function getRemainingSeconds(expiresAt) {
  if (!expiresAt) return 0;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
}

function money(amount) {
  return `₹${currency.format(Number(amount) || 0)}`;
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

function SeatDeck({ title, seats, selectedSeats, soldSeats, heldSeats, onToggle, price }) {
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
        className={`seat-tile ${status}`}
        disabled={isSold || isHeld}
        aria-pressed={isSelected}
        aria-label={`${seat.label}, ${statusLabel}`}
        onClick={() => onToggle(seat.label)}
      >
        <span>{seat.label}</span>
        <small>{statusLabel}</small>
      </button>
    );
  }

  const rows = [];
  for (let index = 0; index < seats.length; index += 4) {
    rows.push(seats.slice(index, index + 4));
  }

  return (
    <section className="seat-deck">
      <div className="seat-deck-heading">
        <strong>{title}</strong>
        <span>{seats.length} seats</span>
      </div>
      {seats.length ? (
        <>
          <div className="seat-driver"><BusFront size={16} /> FRONT</div>
          <div className="seat-grid">
            {rows.map((row, rowIndex) => (
              <div className="seat-row" key={`${title}-${rowIndex}`}>
                {[0, 1].map((column) => row[column]
                  ? renderSeat(row[column])
                  : <span className="seat-empty" key={`${rowIndex}-left-${column}`} />)}
                <span className="seat-aisle" aria-hidden="true" />
                {[2, 3].map((column) => row[column]
                  ? renderSeat(row[column])
                  : <span className="seat-empty" key={`${rowIndex}-right-${column}`} />)}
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

export default function HoldModal({ bus, user, onClose, onCreateHold, onConfirm, onCancel, notify }) {
  const existingHold = bus.activeHold || null;
  const [selectedSeats, setSelectedSeats] = useState(() => existingHold?.seat_numbers || []);
  const [hold, setHold] = useState(existingHold);
  const [stage, setStage] = useState(existingHold ? "passengers" : "seats");
  const [remaining, setRemaining] = useState(() => getRemainingSeconds(existingHold?.expires_at));
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(null);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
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
  const lowerCount = Math.min(totalSeats, Math.ceil(totalSeats / 8) * 4);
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
  const price = Number(bus.price_inr ?? bus.price) || 0;
  const totalFare = sortedSelectedSeats.length * price;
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
    setFieldErrors((current) => ({
      ...current,
      [field]: field === "mobile" && !isValidMobile(value) ? "Invalid mobile number" : "",
    }));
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
              <div className="seat-decks">
                <SeatDeck title="Lower Deck" seats={lowerSeats} selectedSeats={selectedSeats} soldSeats={soldSeats} heldSeats={heldSeats} onToggle={toggleSeat} price={price} />
                <SeatDeck title="Upper Deck" seats={upperSeats} selectedSeats={selectedSeats} soldSeats={soldSeats} heldSeats={heldSeats} onToggle={toggleSeat} price={price} />
              </div>
              <div className="seat-legend">
                <span><i className="available-dot" />Available</span>
                <span><i className="selected-dot" />Selected</span>
                <span><i className="held-dot" />Held</span>
                <span><i className="sold-dot" />Sold</span>
              </div>
              <div className="seat-selection-summary">
                <div><span>Selected seats</span><strong>{sortedSelectedSeats.length ? sortedSelectedSeats.join(", ") : "None yet"}</strong></div>
                <div><span>Ticket total</span><strong>{money(totalFare)}</strong></div>
              </div>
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
                <div className="fare-total"><span>Total payable</span><strong>{money(totalFare)}</strong></div>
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
