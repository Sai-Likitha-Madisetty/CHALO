import { ArrowRight, BedDouble, Clock3, MapPin, Navigation, Armchair, Snowflake, Sofa, Zap } from "lucide-react";
import { getArrivalTime, getRouteDuration, getTime, getTravelDate } from "../bookingUtils.js";

const currency = new Intl.NumberFormat("en-IN");

export default function BusCard({ bus, onHold }) {
  const available = Math.max(0, Number(bus.available_seats) || 0);
  const duration = getRouteDuration(bus);
  const durationLabel = `${duration.hours}h${duration.minutes ? ` ${duration.minutes}m` : ""}`;
  const availabilityLabel = available === 0
    ? "Sold out"
    : available <= 5
      ? `Only ${available} ${available === 1 ? "seat" : "seats"} left`
      : `${available} seats available`;
  const rawOperatorName = (bus.operator_name || "").trim();
  const operatorName = !rawOperatorName || rawOperatorName.toLowerCase() === "chalo demo operator"
    ? "CHALO! Express"
    : rawOperatorName;
  const availabilityClass = available === 0
    ? "availability-sold-out"
    : available <= 5
      ? "availability-urgent"
      : "availability-available";
  const busType = (bus.bus_type || "").toLowerCase();
  const SeatTypeIcon = busType.includes("sleeper") && !busType.includes("semi-sleeper") ? BedDouble : Armchair;
  return (
    <article className="bus-card">
      <div className="card-topline"><span className="operator-name"><span className="operator-icon"><Sofa size={15} /></span>{operatorName}</span><span className="bus-type-tag"><SeatTypeIcon size={12} />{bus.bus_type}</span></div>
      <div className="route-timeline">
        <div className="route-point"><strong>{getTime(bus.departure_time)}</strong><small className="route-departure-date">{getTravelDate(bus.departure_time)}</small><span>{bus.origin || "Origin"}</span></div>
        <div className="route-track"><div className="track-line" /><span className="track-dot" /><span className="track-center"><ArrowRight size={13} /></span><span className="track-dot" /><small className="duration-pill"><Clock3 size={11} /> {durationLabel}</small></div>
        <div className="route-point route-point-end"><strong>{bus.arrival_time ? getTime(bus.arrival_time) : getArrivalTime(bus.departure_time, duration)}</strong><span>{bus.destination || "Destination"}</span></div>
      </div>
      <div className="route-amenities"><span><span className="nonstop-mark"><Navigation size={11} /></span> Non-Stop Express</span><span title="Air conditioning"><Snowflake size={12} /> AC</span><span title="USB charging"><Zap size={12} /> Charging</span></div>
      <div className="route-name"><MapPin size={14} />{bus.route_name || `${bus.origin || "City"} to ${bus.destination || "City"}`}</div>
      <div className="card-bottom">
        <div className="fare-details">
          <div><strong className="fare">₹{currency.format(Number(bus.price_inr || 0))}</strong><span className="fare-caption"> / seat</span></div>
          <span className={`availability-badge ${availabilityClass}`}>{availabilityLabel}</span>
        </div>
        <button disabled={available === 0} onClick={onHold} className={`button button-primary hold-button ${available === 0 ? "disabled-button" : ""}`}>Select seats<ArrowRight size={16} /></button>
      </div>
    </article>
  );
}
