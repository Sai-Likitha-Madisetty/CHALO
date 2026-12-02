import { useMemo, useState } from "react";
import { ArrowDownUp, RefreshCw, Search, SlidersHorizontal } from "lucide-react";

const types = ["All", "AC Sleeper", "Volvo Semi-Sleeper", "EV Express"];

export default function HeroBanner({ buses, filters, selectedPlace, onSelectPlace, setFilters, onRefresh }) {
  const [swapped, setSwapped] = useState(false);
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
    if (key === "origin" || key === "destination") onSelectPlace("");
    setFilters((current) => ({ ...current, [key]: value }));
  }
  function swapCities() {
    setSwapped((current) => !current);
    onSelectPlace("");
    setFilters((current) => ({ ...current, origin: current.destination, destination: current.origin }));
  }
  function routeCountFor(place) {
    const normalized = place.toLocaleLowerCase();
    return buses.filter((bus) =>
      [bus.origin, bus.destination].some((city) => (city || "").trim().toLocaleLowerCase() === normalized),
    ).length;
  }
  return (
    <section className="hero-banner">
      <div className="hero-noise" />
      <div className="hero-content">
        <div className="hero-copy"><span className="hero-kicker"><span className="live-dot" /> INDIA, READY WHEN YOU ARE</span><h1>Your next destination<br />is just a booking away<span>.</span></h1><p>Choose your bus. Book your seat. Let's go!</p></div>
      </div>
      <div className="search-panel">
        <div className="search-controls">
          <label className="search-field"><span>FROM</span><div><Search size={17} /><input list="chalo-origin-places" value={filters.origin} onChange={(event) => set("origin", event.target.value)} placeholder="Leaving from" /></div><datalist id="chalo-origin-places">{places.map((place) => <option key={place} value={place} />)}</datalist></label>
          <button className={`swap-button ${swapped ? "swapped" : ""}`} aria-label="Swap origin and destination" onClick={swapCities}><ArrowDownUp size={16} /></button>
          <label className="search-field"><span>TO</span><div><Search size={17} /><input list="chalo-destination-places" value={filters.destination} onChange={(event) => set("destination", event.target.value)} placeholder="Going to" /></div><datalist id="chalo-destination-places">{places.map((place) => <option key={place} value={place} />)}</datalist></label>
          <div className="type-filter"><span><SlidersHorizontal size={14} /> BUS TYPE</span><div className="no-scrollbar">{types.map((type) => <button key={type} onClick={() => set("type", type)} className={filters.type === type ? "selected" : ""}>{type}</button>)}</div></div>
          <button className="refresh-button" onClick={onRefresh}><RefreshCw size={16} /><span>Refresh</span></button>
        </div>
        <div className="places-strip">
          <div className="places-summary"><span>PLACES COVERED</span><strong>{places.length} Places</strong><small>{buses.length} {buses.length === 1 ? "route" : "routes"}</small></div>
          <div className="place-pills no-scrollbar" role="group" aria-label="Filter routes by city">
            <button aria-pressed={!selectedPlace} className={`place-pill all-places ${!selectedPlace ? "active" : ""}`} onClick={() => onSelectPlace("")}>All Places</button>
            {places.map((place) => {
              const active = selectedPlace.toLocaleLowerCase() === place.toLocaleLowerCase();
              return <button key={place} aria-pressed={active} className={`place-pill ${active ? "active" : ""}`} onClick={() => onSelectPlace(place)}>{place}<small>{routeCountFor(place)}</small></button>;
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
