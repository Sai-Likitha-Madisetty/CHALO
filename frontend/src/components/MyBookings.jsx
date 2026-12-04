import { useEffect, useRef, useState } from "react";
import { ArrowRight, BusFront, Check, CheckCircle2, CircleX, Clock3, Copy, Printer, ShieldCheck, Ticket, TicketCheck } from "lucide-react";
import { formatPnr, getArrivalTime, getRouteDuration, getTime, getTravelDate } from "../bookingUtils.js";
import CancelBookingModal from "./CancelBookingModal.jsx";
import FeedbackModal from "./FeedbackModal.jsx";
import { ChaloBusMark } from "./ChaloLogo.jsx";

function remainingSeconds(expiresAt) {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
}

function formatMobileNumber(value) {
  const mobile = String(value || "").trim();
  if (!mobile) return "";
  const digits = mobile.replace(/\D/g, "");
  const international = mobile.startsWith("+") && digits.match(/^(\d{1,3})(\d{10})$/);
  if (international) {
    if (international[1] === "91") {
      return `+91 ${international[2].slice(0, 5)} ${international[2].slice(5)}`;
    }
    if (international[1] === "1") {
      return `+1 ${international[2].slice(0, 3)} ${international[2].slice(3, 6)} ${international[2].slice(6)}`;
    }
    return `+${international[1]} ${international[2]}`;
  }
  if (!mobile.startsWith("+") && digits.length === 10) {
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return mobile;
}

function Countdown({ expiresAt }) {
  const [seconds, setSeconds] = useState(() => remainingSeconds(expiresAt));
  useEffect(() => {
    const interval = window.setInterval(() => setSeconds(remainingSeconds(expiresAt)), 1000);
    return () => window.clearInterval(interval);
  }, [expiresAt]);
  const value = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return <span className={`mono countdown-badge ${seconds < 30 ? "urgent" : ""}`}><Clock3 size={14} />{value}</span>;
}

function EmptyBookings({ title, message, onBrowse }) {
  return <div className="booking-empty"><span><BusFront size={22} /></span><h3>{title}</h3><p>{message}</p><button className="button button-outline small-button" onClick={onBrowse}>Browse routes <ArrowRight size={14} /></button></div>;
}

function wasCancelledByOperator(booking) {
  return Boolean(
    booking.cancelled_by_operator
    || booking.bus_status === "cancelled"
    || booking.cancellation_reason === "Trip cancelled by operator",
  );
}

function isCancelledBooking(booking) {
  return (booking.status || "").toUpperCase() === "CANCELLED"
    || wasCancelledByOperator(booking);
}

function HoldCard({ hold, onResume, onCancel }) {
  const [busy, setBusy] = useState(false);
  async function cancel() { setBusy(true); try { await onCancel(hold.id); } finally { setBusy(false); } }
  return (
    <article className="hold-booking-card"><div className="booking-card-icon amber-icon"><Clock3 size={18} /></div><div className="booking-card-main"><div className="booking-card-title"><strong>{hold.route_name || `${hold.origin || "Origin"} → ${hold.destination || "Destination"}`}</strong><Countdown expiresAt={hold.expires_at} /></div>    <p>{hold.seats_count} {hold.seats_count === 1 ? "seat" : "seats"} held{hold.seat_numbers?.length ? ` · ${hold.seat_numbers.join(", ")}` : ""} <span>·</span> Expires {new Date(hold.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p></div><div className="booking-card-actions"><button disabled={busy} className="button button-primary small-button" onClick={() => onResume(hold)}>Complete booking</button><button disabled={busy} className="button button-quiet small-button" onClick={cancel}>Cancel hold</button></div></article>
  );
}

function TicketCard({ booking, user, onCancel, onRateRide, notify, cancelled = false }) {
  const [copiedReference, setCopiedReference] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const bookingId = booking.id || booking.booking_id;
  const reference = formatPnr(booking);
  const seatNumbers = Array.isArray(booking.seat_numbers) ? booking.seat_numbers.join(", ") : "";
  const duration = getRouteDuration(booking);
  const arrivalTime = getArrivalTime(booking.departure_time, duration);
  const travelDate = getTravelDate(booking.departure_time);
  const passengers = Array.isArray(booking.passengers) ? booking.passengers : [];
  const passengerContact = passengers.find(
    (passenger) => passenger.contact_mobile || passenger.mobile || passenger.phone_number || passenger.phone,
  );
  const ticketContact = formatMobileNumber(
    booking.contact_mobile
      || booking.contact?.mobile
      || booking.contact?.phone
      || booking.passenger_contact_mobile
      || booking.passenger_contact?.mobile
      || passengerContact?.contact_mobile
      || passengerContact?.mobile
      || passengerContact?.phone_number
      || passengerContact?.phone
      || user?.mobile
      || user?.phone_number,
  ) || booking.contact_email || booking.contact?.email || user?.email;
  const operatorCancelled = wasCancelledByOperator(booking);
  const departureTimestamp = new Date(booking.departure_time).getTime();
  const tripCompleted = !cancelled
    && (booking.status || "CONFIRMED").toUpperCase() === "CONFIRMED"
    && Number.isFinite(departureTimestamp)
    && departureTimestamp <= Date.now();
  const feedback = booking.feedback;
  async function copy(value, setCopied, description) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      notify(`${description} copied.`);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      notify(`Could not copy ${description.toLowerCase()}. Please select it and copy manually.`, "error");
    }
  }
  function printTicket() {
    document.body.classList.add("printing-ticket");
    window.print();
    window.setTimeout(() => document.body.classList.remove("printing-ticket"), 500);
  }
  return (
    <>
      <article className={`ticket-card printable-ticket ${cancelled ? "ticket-cancelled" : ""}`}>
        <div className="ticket-main">
          <div className="ticket-brand"><ChaloBusMark className="h-8 w-auto shrink-0 object-contain" /><span>CHALO! <small>EXPRESS BOARDING PASS</small></span></div>
          <span className={`ticket-status ${cancelled ? "ticket-status-cancelled" : ""} ${tripCompleted ? "ticket-status-completed" : ""}`}>{cancelled ? <CircleX size={14} /> : <CheckCircle2 size={14} />}{cancelled ? operatorCancelled ? "CANCELLED BY OPERATOR · Full refund initiated" : "CANCELLED" : tripCompleted ? "COMPLETED" : "CONFIRMED"}</span>
        </div>
        <div className="ticket-route"><div><span>FROM</span><strong>{booking.origin || "Your city"}</strong></div><ArrowRight className="ticket-arrow" size={20} /><div><span>TO</span><strong>{booking.destination || "Destination"}</strong></div></div>
        <div className="ticket-tripline"><strong>{booking.route_name || `${booking.origin || "Origin"} → ${booking.destination || "Destination"}`}</strong><span>{travelDate} · {getTime(booking.departure_time)} – {arrivalTime}</span></div>
        <div className="ticket-details">
          <div><span>BOOKING REFERENCE</span><button className="copy-reference mono" title="Copy booking reference" onClick={() => copy(reference, setCopiedReference, "Booking reference")}>{reference}{copiedReference ? <Check size={12} /> : <Copy size={12} />}</button></div>
          <div><span>PASSENGERS</span><strong>{booking.seats_count} {booking.seats_count === 1 ? "seat" : "seats"}</strong></div>
          <div><span>SEATS</span><strong className="seat-numbers">{seatNumbers || "—"}</strong></div>
          <div><span>BUS</span><strong>{booking.bus_type || "Express"} · {String(booking.bus_id || "").slice(-6).toUpperCase()}</strong></div>
          <div><span>FARE</span><strong>₹{Number(booking.total_fare || booking.fare || 0).toLocaleString("en-IN")}</strong></div>
        </div>
        {passengers.length > 0 && <div className="ticket-passengers"><span>PASSENGERS</span>{passengers.map((passenger) => <p key={`${passenger.seat_number}-${passenger.full_name}`}><strong>{passenger.full_name}</strong><small>{passenger.seat_number} · {passenger.age} yrs · {passenger.category}</small></p>)}</div>}
        {ticketContact && <div className="ticket-contact">Ticket contact: {ticketContact}</div>}
        <div className="ticket-footer">
          <span className={`verified-key ${cancelled ? "cancelled-detail" : ""}`}>
            {cancelled ? <CircleX size={14} /> : <ShieldCheck size={14} />}
            {cancelled ? `Cancelled${booking.cancellation_reason ? ` · ${booking.cancellation_reason}` : ""}` : "Securely confirmed"}
          </span>
          <div className="ticket-footer-actions">
            {!cancelled && <button className="print-ticket" onClick={printTicket}><Printer size={13} />Print ticket</button>}
            {tripCompleted && feedback && <span className="feedback-submitted-pill">{feedback.took_ride ? `★ ${feedback.rating}/5 · Feedback submitted` : "Marked: Did not travel"}</span>}
            {tripCompleted && !feedback && <button className="rate-ride-ticket" onClick={() => onRateRide(booking)}>Rate your ride</button>}
            {!cancelled && <button className={`cancel-ticket ${tripCompleted ? "past-trip-cancel" : ""}`} disabled={tripCompleted} title={tripCompleted ? "Trip date has passed" : undefined} onClick={() => setCancelOpen(true)}>Cancel ticket</button>}
          </div>
        </div>
      </article>
      {cancelOpen && <CancelBookingModal booking={booking} onClose={() => setCancelOpen(false)} onConfirm={(reason) => onCancel(bookingId, reason)} />}
    </>
  );
}

function BookingSkeleton() {
  return <div className="booking-skeleton-card"><span /><span /><span /></div>;
}

export default function MyBookings({ holds, bookings, loading, user, onBrowse, onResumeHold, onCancelHold, onCancelBooking, onSubmitFeedback, notify }) {
  const [tab, setTab] = useState("holds");
  const [feedbackBooking, setFeedbackBooking] = useState(null);
  const observedOperatorCancellations = useRef(new Set());
  const activeHolds = holds.filter((hold) => (hold.status || "ACTIVE").toUpperCase() === "ACTIVE");
  const confirmedBookings = bookings.filter((booking) => (booking.status || "CONFIRMED").toUpperCase() === "CONFIRMED" && !isCancelledBooking(booking));
  const cancelledBookings = bookings.filter(isCancelledBooking);
  useEffect(() => {
    const operatorCancellationIds = new Set(
      bookings.filter(wasCancelledByOperator).map((booking) => booking.id || booking.booking_id),
    );
    const hasNewOperatorCancellation = [...operatorCancellationIds].some(
      (id) => !observedOperatorCancellations.current.has(id),
    );
    observedOperatorCancellations.current = operatorCancellationIds;
    if (hasNewOperatorCancellation && tab === "tickets") setTab("cancelled");
  }, [bookings, tab]);
  async function cancelTicket(bookingId, reason) {
    const result = await onCancelBooking(bookingId, reason);
    if (result) setTab("cancelled");
    return result;
  }
  async function submitFeedback(details) {
    if (typeof onSubmitFeedback !== "function") {
      throw new Error("Feedback submission is unavailable right now. Please try again later.");
    }
    if (!feedbackBooking) {
      throw new Error("Select a ticket before submitting feedback.");
    }
    await onSubmitFeedback(feedbackBooking.id || feedbackBooking.booking_id, details);
    setFeedbackBooking(null);
  }
  return (
    <section className="bookings-page">
      <div className="page-heading"><div><span className="eyebrow">YOUR TRAVEL, ALL TOGETHER</span><h1>My bookings<span>.</span></h1><p>Every seat held and every ticket issued, right here.</p></div><div className="booking-summary"><span><Clock3 size={15} />{activeHolds.length} active</span><span><TicketCheck size={15} />{confirmedBookings.length} confirmed</span></div></div>
      <div className="booking-tabs" aria-label="Booking status">
        <button aria-pressed={tab === "holds"} className={tab === "holds" ? "active" : ""} onClick={() => setTab("holds")}><Clock3 size={16} />Active holds<span>{activeHolds.length}</span></button>
        <button aria-pressed={tab === "tickets"} className={tab === "tickets" ? "active" : ""} onClick={() => setTab("tickets")}><Ticket size={16} />Confirmed tickets<span>{confirmedBookings.length}</span></button>
        <button aria-pressed={tab === "cancelled"} className={tab === "cancelled" ? "active" : ""} onClick={() => setTab("cancelled")}><CircleX size={16} />Cancelled<span>{cancelledBookings.length}</span></button>
      </div>
      {loading ? <div className="booking-skeleton-list">{[1, 2, 3].map((item) => <BookingSkeleton key={item} />)}</div>
        : tab === "holds" ? activeHolds.length ? <div className="booking-list">{activeHolds.map((hold) => <HoldCard key={hold.id} hold={hold} onResume={onResumeHold} onCancel={onCancelHold} />)}</div> : <EmptyBookings title="No active holds right now" message="Browse routes to lock seats for 2 minutes and keep your place while you check out." onBrowse={onBrowse} />
          : tab === "tickets" ? confirmedBookings.length ? <div className="ticket-list">{confirmedBookings.map((booking) => <TicketCard key={booking.id || booking.booking_id} booking={booking} user={user} onCancel={cancelTicket} onRateRide={setFeedbackBooking} notify={notify} />)}</div> : <EmptyBookings title="No tickets just yet" message="Browse routes, choose your seats, and your confirmed tickets will be waiting here." onBrowse={onBrowse} />
            : cancelledBookings.length ? <div className="ticket-list">{cancelledBookings.map((booking) => <TicketCard key={booking.id || booking.booking_id} booking={booking} user={user} cancelled notify={notify} />)}</div> : <EmptyBookings title="No cancelled tickets" message="Cancelled bookings will be kept here for your records." onBrowse={onBrowse} />}
      {feedbackBooking && <FeedbackModal booking={feedbackBooking} onClose={() => setFeedbackBooking(null)} onSubmitFeedback={submitFeedback} />}
    </section>
  );
}
