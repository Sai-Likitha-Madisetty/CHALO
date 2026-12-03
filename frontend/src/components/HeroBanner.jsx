import { useMemo, useState } from "react";
import { ArrowDownUp, CalendarDays, RefreshCw, Search, SlidersHorizontal } from "lucide-react";

const types = ["All", "Sleeper", "Seater", "Semi-Sleeper"];

function dateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function HeroBanner({ buses, filters, setFilters, onRefresh, onSearchChange, onSearch }) {
  const [swapped, setSwapped] = useState(false);
  const today = dateInputValue(new Date());
  const places = useMemo(() => {
    const byName = new Map();
    buses.forEach((bus) => {
      [bus.origin, bus.destination].forEach((value) => {
        const name = (value || "").trim();
        if (name && !byName.has(name.toLocaleLowerCase())) byName.set(name.toLocaleLowerCase(), name);
      });
    });
    return [...byName.values()].sort((left, right) => left.localeCompare(right, undefined, { sensitivity: "base" }));
  }, [buses]);

  function set(key, value) {
    if (key === "origin" || key === "destination" || key === "date") onSearchChange(key, value);
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function swapCities() {
    setSwapped((current) => !current);
    onSearchChange();
    setFilters((current) => ({ ...current, origin: current.destination, destination: current.origin }));
  }

  return (
    <section className="hero-banner">
      <div className="hero-noise" />
      <div className="hero-content">
        <div className="hero-copy"><span className="hero-kicker"><span className="live-dot" /> INDIA, READY WHEN YOU ARE</span><h1>Find a bus for<br />your next trip<span>.</span></h1><p>Choose your cities, compare buses and pick your seat.</p></div>
      </div>
      <div className="search-panel">
        <div className="search-controls">
          <label className="search-field"><span>FROM</span><div><Search size={17} /><input aria-label="From city" list="chalo-origin-places" value={filters.origin} onChange={(event) => set("origin", event.target.value)} placeholder="Leaving from" /></div><datalist id="chalo-origin-places">{places.map((place) => <option key={place} value={place} />)}</datalist></label>
          <button type="button" className={`swap-button ${swapped ? "swapped" : ""}`} aria-label="Swap origin and destination" onClick={swapCities}><ArrowDownUp size={16} /></button>
          <label className="search-field"><span>TO</span><div><Search size={17} /><input aria-label="To city" list="chalo-destination-places" value={filters.destination} onChange={(event) => set("destination", event.target.value)} placeholder="Going to" /></div><datalist id="chalo-destination-places">{places.map((place) => <option key={place} value={place} />)}</datalist></label>
          <div className="date-filter-control">
            <label className="search-field"><span>DATE</span><div><CalendarDays size={16} /><input aria-label="Departure date" type="date" min={today} value={filters.date} onChange={(event) => set("date", event.target.value)} /></div></label>
            {filters.date && <button type="button" className="date-filter-clear" onClick={() => set("date", "")}>Clear</button>}
          </div>
          <div className="type-filter"><span><SlidersHorizontal size={14} /> BUS TYPE</span><div className="no-scrollbar">{types.map((type) => <button type="button" key={type} onClick={() => set("type", type)} className={filters.type === type ? "selected" : ""}>{type}</button>)}</div></div>
          <button type="button" className="refresh-button" onClick={onRefresh}><RefreshCw size={16} /><span>Refresh</span></button>
          <button type="button" className="search-buses-button" disabled={!((filters.origin.trim() && filters.destination.trim()) || filters.date)} onClick={onSearch}><Search size={15} />Search buses</button>
        </div>
      </div>
    </section>
  );
}
