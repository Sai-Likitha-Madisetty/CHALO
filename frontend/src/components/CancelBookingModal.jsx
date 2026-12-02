import { useState } from "react";
import { AlertTriangle, ArrowRight, X } from "lucide-react";
import { formatPnr } from "../bookingUtils.js";

const reasons = ["Change of plans", "Booked by mistake", "Found another bus"];
function formatCurrency(value) {
  const amount = Number(value || 0);
  const currency = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `₹${currency.format(amount)}`;
}

export default function CancelBookingModal({ booking, onClose, onConfirm }) {
  const [reason, setReason] = useState(reasons[0]);
  const [busy, setBusy] = useState(false);
  const fare = Number(booking.total_fare || booking.fare || 0);
  const cancellationFee = Number(booking.cancellation_fee ?? fare * 0.1);
  const refund = Number(booking.refund_amount ?? fare - cancellationFee);
  const seats = Array.isArray(booking.seat_numbers) ? booking.seat_numbers : [];

  async function confirmCancellation() {
    setBusy(true);
    let cancelled = false;
    try {
      cancelled = Boolean(await onConfirm(reason));
    } finally {
      setBusy(false);
    }
    if (cancelled) onClose();
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section className="modal-card cancel-dialog" role="dialog" aria-modal="true" aria-labelledby="cancel-heading">
        <button className="modal-close" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={20} /></button>
        <span className="cancel-icon"><AlertTriangle size={20} /></span>
        <span className="modal-kicker">CANCEL BOOKING</span>
        <h2 id="cancel-heading">Are you sure you want to cancel?</h2>
        <div className="cancel-trip-details">
          <strong>{booking.origin || "Your city"} <ArrowRight size={14} /> {booking.destination || "Destination"}</strong>
          <span>PNR <b className="mono">{formatPnr(booking)}</b></span>
          <span>{booking.seats_count} {booking.seats_count === 1 ? "seat" : "seats"}{seats.length ? ` · Seats: ${seats.join(", ")}` : ""}</span>
        </div>
        <div className="refund-summary" aria-label="Refund summary">
          <h3>Refund summary</h3>
          <div><span>Fare paid</span><strong>{formatCurrency(fare)}</strong></div>
          <div><span>Cancellation fee <small>(10%)</small></span><strong>{formatCurrency(cancellationFee)}</strong></div>
          <div className="refund-total"><span>Net refund amount</span><strong>{formatCurrency(refund)}</strong></div>
        </div>
        <div className="cancellation-reasons">
          <span>Why are you cancelling?</span>
          <div>
            {reasons.map((item) => (
              <button
                type="button"
                key={item}
                className={`reason-pill ${reason === item ? "selected" : ""}`}
                aria-pressed={reason === item}
                disabled={busy}
                onClick={() => setReason(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
        <p className="refund-disclaimer">Refund amounts are estimates. Payment processing is not connected to this app.</p>
        <div className="cancel-actions">
          <button type="button" className="button button-outline" disabled={busy} onClick={onClose}>Keep Ticket</button>
          <button type="button" className="button button-danger" disabled={busy} onClick={confirmCancellation}>
            {busy ? "Cancelling..." : "Confirm Cancellation"}
          </button>
        </div>
      </section>
    </div>
  );
}
