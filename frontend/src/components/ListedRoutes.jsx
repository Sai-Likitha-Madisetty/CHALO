import { ArrowRight, BusFront, CalendarDays, CirclePlus, Clock3, IndianRupee, TicketCheck } from "lucide-react";

const currency = new Intl.NumberFormat("en-IN");

function formatDeparture(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Departure time unavailable";
  return date.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function RouteSkeleton() {
  return <div className="listed-route-skeleton"><span /><span /><span /><i /></div>;
}

function ListedRouteCard({ bus }) {
  const available = Number(bus.available_seats || 0);
  const capacity = Number(bus.total_seats || 0);
  const sold = Math.max(0, capacity - available);
  const soldPercent = capacity ? Math.min(100, (sold / capacity) * 100) : 0;
  const status = available > 0 ? "Taking bookings" : "Fully booked";
  return (
    <article className="listed-route-card">
      <div className="listed-route-main">
        <span className="listed-route-icon"><BusFront size={18} /></span>
        <div className="listed-route-title">
          <strong>{bus.route_name}</strong>
          <span>{bus.origin} <ArrowRight size={12} /> {bus.destination}</span>
        </div>
        <span className={`route-status ${available > 0 ? "route-status-open" : "route-status-full"}`}><i />{status}</span>
      </div>
      <div className="listed-route-details">
        <span><CalendarDays size={14} />{formatDeparture(bus.departure_time)}</span>
        <span><IndianRupee size={14} />₹{currency.format(Number(bus.price_inr || 0))} <small>/ seat</small></span>
        <div className="route-occupancy">
          <div className="occupancy-label"><span><TicketCheck size={14} /> Live seats</span><strong>{available} <small>/ {capacity} available</small></strong></div>
          <div className="occupancy-track"><span style={{ width: `${soldPercent}%` }} /></div>
        </div>
      </div>
    </article>
  );
}

export default function ListedRoutes({ routes, loading, error, onRefresh, isFallback, onCreate }) {
  return (
    <section className="listed-routes-section">
      <div className="listed-routes-heading">
        <div>
          <span className="eyebrow">YOUR FLEET AT A GLANCE</span>
          <h2>{isFallback ? "Active routes on CHALO!" : "Your listed routes"}</h2>
          <p>{isFallback ? "No routes are listed under your account yet — here are the open routes travellers can book." : "A live view of your bus schedule and available seats."}</p>
        </div>
        <button className="button button-outline list-route-action" onClick={onCreate}><CirclePlus size={16} /> List another bus</button>
      </div>
      <div className="listed-routes-list">
        {loading ? [1, 2, 3].map((item) => <RouteSkeleton key={item} />)
          : error && routes.length === 0 ? <div className="listed-routes-empty"><span><BusFront size={21} /></span><strong>We couldn't load your routes</strong><p>Please try again. Your listed routes will be here as soon as they're available.</p><button className="button button-outline small-button" onClick={onRefresh}>Try again <ArrowRight size={14} /></button></div>
            : routes.length ? routes.map((bus) => <ListedRouteCard key={bus.id} bus={bus} />)
                : <div className="listed-routes-empty"><span><BusFront size={21} /></span><strong>{isFallback ? "No open routes right now" : "No routes listed yet"}</strong><p>{isFallback ? "Create your own bus route and it will appear here as soon as it is ready for bookings." : "Share your first route with travellers and keep every seat in view."}</p><button className="button button-primary small-button" onClick={onCreate}>{isFallback ? "List a bus" : "List your first bus"} <ArrowRight size={14} /></button></div>}
      </div>
    </section>
  );
}
