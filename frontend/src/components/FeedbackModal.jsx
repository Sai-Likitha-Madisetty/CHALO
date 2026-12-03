import { useState } from "react";
import { Star, X } from "lucide-react";
import { getErrorMessage } from "../api.js";
import "./FeedbackModal.css";

const ratingLabels = ["Poor", "Fair", "Good", "Very Good", "Excellent"];
const positiveHighlights = [
  "On-time departure",
  "Clean cabin",
  "Comfortable seats",
  "Smooth driving",
  "Helpful staff",
];
const improvementHighlights = [
  "Late departure",
  "Cleanliness",
  "AC temperature",
  "Seat comfort",
  "Driving speed",
];
const noShowReasons = [
  "Missed bus",
  "Change of plans",
  "Health / Emergency",
  "Booked another bus",
];

function toggleItem(items, item) {
  return items.includes(item) ? items.filter((value) => value !== item) : [...items, item];
}

export default function FeedbackModal({ booking, onClose, onSubmitFeedback }) {
  const [tookRide, setTookRide] = useState(null);
  const [rating, setRating] = useState(null);
  const [highlights, setHighlights] = useState([]);
  const [noShowReason, setNoShowReason] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const route = booking.route_name || `${booking.origin || "Your city"} → ${booking.destination || "Destination"}`;

  async function submit(event) {
    event.preventDefault();
    if (tookRide === null) {
      setError("Choose whether you took this ride.");
      return;
    }
    if (tookRide && rating === null) {
      setError("Please select a star rating.");
      return;
    }
    if (typeof onSubmitFeedback !== "function") {
      setError("Feedback submission is unavailable right now. Please try again later.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSubmitFeedback({
        took_ride: tookRide,
        rating: tookRide ? rating : null,
        highlights: tookRide && highlights.length ? highlights : null,
        no_show_reason: tookRide ? null : noShowReason || null,
        comment: comment.trim() || null,
      });
      onClose();
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="feedback-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section className="feedback-modal" role="dialog" aria-modal="true" aria-labelledby="feedback-title">
        <button className="feedback-close" type="button" onClick={onClose} disabled={busy} aria-label="Close feedback">
          <X size={19} />
        </button>
        <span className="feedback-eyebrow">YOUR JOURNEY MATTERS</span>
        <h2 id="feedback-title">How was your ride?</h2>
        <p className="feedback-route">{route}</p>
        <form onSubmit={submit}>
          <fieldset className="feedback-question">
            <legend>Did you take this ride?</legend>
            <div className="feedback-travel-options">
              <button
                type="button"
                aria-pressed={tookRide === true}
                className={tookRide === true ? "selected" : ""}
                onClick={() => { setTookRide(true); setError(""); }}
              >
                <span aria-hidden="true">✓</span>
                <span>Yes, I travelled</span>
              </button>
              <button
                type="button"
                aria-pressed={tookRide === false}
                className={tookRide === false ? "selected" : ""}
                onClick={() => { setTookRide(false); setError(""); }}
              >
                <span aria-hidden="true">↗</span>
                <span>No, I didn&apos;t take the ride</span>
              </button>
            </div>
          </fieldset>

          {tookRide === true && (
            <>
              <fieldset className="feedback-question feedback-rating">
                <legend>How would you rate your experience?</legend>
                <div className="feedback-stars" role="group" aria-label="Rate from one to five stars">
                  {ratingLabels.map((label, index) => {
                    const value = index + 1;
                    return (
                      <button
                        key={label}
                        type="button"
                        aria-label={`${value} star${value === 1 ? "" : "s"} — ${label}`}
                        aria-pressed={rating === value}
                        title={`${value} = ${label}`}
                        className={rating >= value ? "active" : ""}
                        onClick={() => { setRating(value); setError(""); }}
                      >
                        <Star size={30} fill={rating >= value ? "currentColor" : "none"} />
                      </button>
                    );
                  })}
                </div>
                <div className="feedback-rating-labels">
                  {ratingLabels.map((label, index) => <span key={label}>{index + 1} = {label}</span>)}
                </div>
              </fieldset>
              <fieldset className="feedback-question">
                <legend>What went well?</legend>
                <div className="feedback-chips">
                  {positiveHighlights.map((item) => (
                    <button key={item} type="button" aria-pressed={highlights.includes(item)} className={highlights.includes(item) ? "selected positive" : ""} onClick={() => setHighlights((items) => toggleItem(items, item))}>
                      {item}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="feedback-question">
                <legend>What could be better?</legend>
                <div className="feedback-chips">
                  {improvementHighlights.map((item) => (
                    <button key={item} type="button" aria-pressed={highlights.includes(item)} className={highlights.includes(item) ? "selected improvement" : ""} onClick={() => setHighlights((items) => toggleItem(items, item))}>
                      {item}
                    </button>
                  ))}
                </div>
              </fieldset>
            </>
          )}

          {tookRide === false && (
            <fieldset className="feedback-question">
              <legend>What happened? (optional)</legend>
              <div className="feedback-chips">
                {noShowReasons.map((reason) => (
                  <button key={reason} type="button" aria-pressed={noShowReason === reason} className={noShowReason === reason ? "selected improvement" : ""} onClick={() => setNoShowReason((current) => current === reason ? "" : reason)}>
                    {reason}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {tookRide !== null && (
            <label className="feedback-comment">
              <span>{tookRide ? "Share anything else about your experience (optional)" : "Add an optional note"}</span>
              <textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={2000} rows={3} />
            </label>
          )}
          {error && <p className="feedback-error" role="alert">{error}</p>}
          <div className="feedback-actions">
            <button type="button" className="feedback-cancel" disabled={busy} onClick={onClose}>Not now</button>
            <button type="submit" className="feedback-submit" disabled={busy || tookRide === null || (tookRide && rating === null)}>
              {busy ? "Submitting…" : "Submit feedback"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
