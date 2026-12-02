import { useEffect, useRef, useState } from "react";
import { ArrowRight, Clock3, LockKeyhole, X } from "lucide-react";

function secondsLeft(expiresAt, now) {
  const expiry = new Date(expiresAt).getTime();
  return Number.isNaN(expiry) ? 0 : Math.max(0, Math.ceil((expiry - now) / 1000));
}

function formatTime(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function ActiveHoldBanner({ holds, onResume, onRelease, onRefresh }) {
  const [now, setNow] = useState(Date.now());
  const [busyHold, setBusyHold] = useState(null);
  const refreshedExpired = useRef(new Set());

  useEffect(() => {
    if (!holds.length) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [holds.length]);

  const active = holds.filter((hold) =>
    (hold.status || "ACTIVE").toUpperCase() === "ACTIVE" && secondsLeft(hold.expires_at, now) > 0,
  );
  const expiredIds = holds
    .filter((hold) => (hold.status || "ACTIVE").toUpperCase() === "ACTIVE" && secondsLeft(hold.expires_at, now) === 0)
    .map((hold) => hold.id);

  useEffect(() => {
    const needsRefresh = expiredIds.some((id) => !refreshedExpired.current.has(id));
    if (!needsRefresh) return;
    expiredIds.forEach((id) => refreshedExpired.current.add(id));
    onRefresh();
  }, [expiredIds.join(","), onRefresh]);

  async function releaseHold(hold) {
    setBusyHold(hold.id);
    try {
      await onRelease(hold.id);
    } finally {
      setBusyHold(null);
    }
  }

  if (!active.length) return null;

  return (
    <aside className="active-hold-dock" aria-label="Active seat holds">
      <div className="hold-dock-heading"><span><LockKeyhole size={15} /> SEATS ON HOLD</span><span className="hold-dock-count">{active.length}</span></div>
      <div className="hold-dock-list">
        {active.map((hold) => {
          const remaining = secondsLeft(hold.expires_at, now);
          const urgent = remaining < 30;
          return (
            <article className="hold-dock-item" key={hold.id}>
              <div className="dock-route">
                <span className="dock-live"><i /> LIVE HOLD</span>
                <strong>{hold.route_name || `${hold.origin || "Origin"} → ${hold.destination || "Destination"}`}</strong>
                <small>{hold.seats_count} {hold.seats_count === 1 ? "seat" : "seats"} reserved</small>
              </div>
              <span className={`dock-timer mono ${urgent ? "urgent" : ""}`}><Clock3 size={14} />{formatTime(remaining)}</span>
              <button disabled={busyHold === hold.id} className="dock-confirm" onClick={() => onResume(hold)}>Complete booking<ArrowRight size={14} /></button>
              <button disabled={busyHold === hold.id} className="dock-release" onClick={() => releaseHold(hold)} aria-label={`Release hold for ${hold.route_name}`}><X size={15} /><span>Release</span></button>
            </article>
          );
        })}
      </div>
    </aside>
  );
}
