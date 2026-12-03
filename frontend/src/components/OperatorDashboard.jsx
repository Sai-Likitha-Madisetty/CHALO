import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  BusFront,
  CalendarClock,
  Check,
  CircleDollarSign,
  Clock3,
  LayoutGrid,
  List,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  TicketCheck,
  Users,
  X,
} from "lucide-react";
import { getErrorMessage, operatorApi } from "../api.js";
import CreateBusModal from "./CreateBusModal.jsx";
import "./OperatorDashboard.css";

const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const displayDate = (value) => value
  ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value))
  : "Time not set";

function localDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function StatusPill({ status }) {
  const cancelled = status === "cancelled";
  return <span className={`operator-status ${cancelled ? "is-cancelled" : "is-scheduled"}`}><i />{cancelled ? "Cancelled" : "Scheduled"}</span>;
}

function SeatProgress({ bus }) {
  const booked = Number(bus.booked_seats || 0);
  const total = Number(bus.total_seats || 0);
  const percent = total ? Math.min(100, Math.round((booked / total) * 100)) : 0;
  return <div className="operator-progress">
    <div className="operator-progress-label"><span>{booked} / {total} booked</span><strong>{percent}%</strong></div>
    <div className="operator-progress-track"><span style={{ width: `${percent}%` }} /></div>
    <small>{Number(bus.held_seats || 0)} held · {Number(bus.available_seats || 0)} available</small>
  </div>;
}

function EditBusModal({ bus, onClose, onSave, busy }) {
  const [form, setForm] = useState({
    origin: bus.origin || "",
    destination: bus.destination || "",
    bus_type: bus.bus_type || "AC Sleeper",
    departure_time: localDateTime(bus.departure_time),
    arrival_time: localDateTime(bus.arrival_time),
    price_inr: String(bus.price_inr ?? ""),
    status: bus.status || "scheduled",
  });
  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  async function submit(event) {
    event.preventDefault();
    await onSave({
      ...form,
      route_name: `${form.origin} → ${form.destination}`,
      departure_time: new Date(form.departure_time).toISOString(),
      arrival_time: form.arrival_time ? new Date(form.arrival_time).toISOString() : null,
      price_inr: Number(form.price_inr),
    });
  }
  return <div className="operator-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="operator-dialog operator-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="edit-bus-title">
      <button className="operator-dialog-close" type="button" onClick={onClose} aria-label="Close"><X size={19} /></button>
      <span className="operator-eyebrow">UPDATE SCHEDULE</span>
      <h2 id="edit-bus-title">Edit {bus.bus_number || "bus"}</h2>
      <form className="operator-edit-form" onSubmit={submit}>
        <div className="operator-form-grid">
          <label>Origin<input name="origin" required value={form.origin} onChange={update} /></label>
          <label>Destination<input name="destination" required value={form.destination} onChange={update} /></label>
          <label>Bus type<select name="bus_type" value={form.bus_type} onChange={update}><option>AC Sleeper</option><option>Non-AC Seater</option><option>Semi-Sleeper</option><option>Volvo Multi-Axle</option></select></label>
          <label>Ticket price (₹)<input name="price_inr" required min="1" type="number" value={form.price_inr} onChange={update} /></label>
          <label>Departure<input name="departure_time" required type="datetime-local" value={form.departure_time} onChange={update} /></label>
          <label>Arrival<input name="arrival_time" type="datetime-local" value={form.arrival_time} onChange={update} /></label>
          <label className="operator-form-full">Trip status<select name="status" value={form.status} onChange={update}><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option></select></label>
        </div>
        <div className="operator-dialog-actions"><button type="button" className="operator-button operator-button-muted" onClick={onClose}>Discard</button><button type="submit" className="operator-button operator-button-primary" disabled={busy}>{busy ? <LoaderCircle className="operator-spin" size={16} /> : <Check size={16} />}Save changes</button></div>
      </form>
    </section>
  </div>;
}

function ManifestModal({ bus, onClose, manifest, loading, error }) {
  const counts = useMemo(() => (manifest?.seats || []).reduce((result, seat) => {
    result[seat.status] = (result[seat.status] || 0) + 1;
    return result;
  }, { booked: 0, held: 0, available: 0 }), [manifest]);
  return <div className="operator-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="operator-dialog operator-manifest-dialog" role="dialog" aria-modal="true" aria-labelledby="manifest-title">
      <button className="operator-dialog-close" type="button" onClick={onClose} aria-label="Close"><X size={19} /></button>
      <span className="operator-eyebrow">LIVE SEAT &amp; PASSENGER MANIFEST</span>
      <h2 id="manifest-title">{bus.origin} <span>→</span> {bus.destination}</h2>
      <p className="operator-dialog-subtitle">{bus.bus_number || bus.route_name} · {bus.operator_name}</p>
      {loading ? <div className="operator-loading"><LoaderCircle className="operator-spin" />Loading live seat inventory…</div>
        : error ? <div className="operator-error" role="alert">{error}</div>
          : <div className="operator-manifest-content">
            <div className="operator-manifest-summary">
              <span><i className="seat-dot booked" />Booked <b>{counts.booked}</b></span>
              <span><i className="seat-dot held" />Held <b>{counts.held}</b></span>
              <span><i className="seat-dot available" />Available <b>{counts.available}</b></span>
            </div>
            <div className="operator-seat-map" aria-label="Seat status map">
              {(manifest?.seats || []).map((seat) => <div key={seat.seat_number} className={`operator-seat ${seat.status}`} title={seat.status === "booked" ? `${seat.passenger_name || "Passenger"} · ${seat.passenger_email || ""}` : seat.status === "held" ? `Held by ${seat.passenger_name || "Passenger"} · expires ${displayDate(seat.hold_expires_at)}` : "Available"}>
                <strong>{seat.seat_number}</strong>
                <small>{seat.status === "booked" ? seat.passenger_name || seat.booking_reference?.slice(0, 8) : seat.status === "held" ? "Held" : "Open"}</small>
              </div>)}
            </div>
            <div className="operator-manifest-lists">
              <section><h3><TicketCheck size={16} /> Confirmed bookings</h3>
                {(manifest?.bookings || []).length ? manifest.bookings.map((booking) => <article className="operator-manifest-person" key={booking.id}><div><strong>{booking.passenger_names?.join(", ") || "Passenger"}</strong><span>{booking.email}</span></div><code>{booking.reference}</code><small>Seat{booking.seat_numbers.length === 1 ? "" : "s"} {booking.seat_numbers.join(", ")}</small></article>) : <p className="operator-empty-inline">No confirmed bookings yet.</p>}
              </section>
              <section><h3><Clock3 size={16} /> Active holds</h3>
                {(manifest?.holds || []).length ? manifest.holds.map((hold) => <article className="operator-manifest-person" key={hold.id}><div><strong>{hold.passenger_name}</strong><span>{hold.email}</span></div><small>Seat{hold.seat_numbers.length === 1 ? "" : "s"} {hold.seat_numbers.join(", ")} · expires {displayDate(hold.expires_at)}</small></article>) : <p className="operator-empty-inline">No active holds.</p>}
              </section>
            </div>
          </div>}
    </section>
  </div>;
}

function BusCard({ bus, onManifest, onEdit, onCancel, actionBusy }) {
  return <article className="operator-bus-card">
    <div className="operator-bus-card-top"><div className="operator-bus-ident"><span className="operator-bus-icon"><BusFront size={19} /></span><div><strong>{bus.bus_number || "Registration pending"}</strong><span>{bus.operator_name}</span></div></div><StatusPill status={bus.status} /></div>
    <span className="operator-type-badge">{bus.bus_type}</span>
    <h3>{bus.origin} <span>→</span> {bus.destination}</h3>
    <p className="operator-route-name">{bus.route_name}</p>
    <div className="operator-trip-times"><span><small>DEPARTURE</small><strong>{displayDate(bus.departure_time)}</strong></span><ArrowDownRight size={17} /><span><small>ARRIVAL</small><strong>{displayDate(bus.arrival_time)}</strong></span></div>
    <div className="operator-card-fare"><span>Ticket fare</span><strong>{money(bus.price_inr)} <small>/ seat</small></strong></div>
    {Number(bus.feedback_count || 0) > 0 && <span className="operator-rating-badge" title="Passenger ride feedback"><Star size={12} fill="currentColor" /> {bus.average_rating == null ? "—" : Number(bus.average_rating).toFixed(1)} ({bus.feedback_count} {Number(bus.feedback_count) === 1 ? "review" : "reviews"})</span>}
    <SeatProgress bus={bus} />
    <div className="operator-bus-actions"><button className="operator-button operator-button-muted" onClick={() => onManifest(bus)}>View Manifest</button><button className="operator-button operator-button-muted" onClick={() => onEdit(bus)}><Pencil size={14} />Edit</button>{bus.status === "scheduled" ? <button className="operator-button operator-button-danger" disabled={actionBusy} onClick={() => onCancel(bus)}>{actionBusy ? "Updating…" : "Cancel Trip"}</button> : <button className="operator-button operator-button-muted" disabled={actionBusy} onClick={() => onCancel(bus)}>{actionBusy ? "Updating…" : "Reinstate"}</button>}</div>
  </article>;
}

export default function OperatorDashboard({ user, notify }) {
  const [buses, setBuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [layout, setLayout] = useState("cards");
  const [showCreate, setShowCreate] = useState(false);
  const [editingBus, setEditingBus] = useState(null);
  const [manifestBus, setManifestBus] = useState(null);
  const [manifest, setManifest] = useState(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [manifestError, setManifestError] = useState("");
  const [busyBusId, setBusyBusId] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const refresh = useCallback(async (silent = false) => {
    if (user?.role !== "operator") return;
    if (!silent) setLoading(true);
    try {
      setBuses(await operatorApi.buses());
    } catch (error) {
      notify(getErrorMessage(error), "error");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [notify, user?.role]);

  useEffect(() => {
    if (user?.role !== "operator") return undefined;
    refresh();
    const timer = window.setInterval(() => refresh(true), 15000);
    return () => window.clearInterval(timer);
  }, [refresh, user?.role]);

  const filteredBuses = useMemo(() => buses.filter((bus) => {
    const query = search.trim().toLocaleLowerCase();
    const matchesSearch = !query || [bus.origin, bus.destination, bus.route_name, bus.bus_number, bus.operator_name]
      .some((value) => (value || "").toLocaleLowerCase().includes(query));
    const matchesStatus = statusFilter === "all" || bus.status === statusFilter;
    const normalizedType = (bus.bus_type || "").toLocaleLowerCase();
    const matchesType = typeFilter === "all" || normalizedType.includes(typeFilter);
    return matchesSearch && matchesStatus && matchesType;
  }), [buses, search, statusFilter, typeFilter]);

  const totals = useMemo(() => buses.reduce((result, bus) => ({
    capacity: result.capacity + (bus.status === "scheduled" ? Number(bus.total_seats || 0) : 0),
    confirmedBookings: result.confirmedBookings + Number(bus.confirmed_bookings || 0),
    revenue: result.revenue + Number(bus.revenue || 0),
  }), { capacity: 0, confirmedBookings: 0, revenue: 0 }), [buses]);

  async function createBus(details) {
    try {
      await operatorApi.createBus(details);
      setShowCreate(false);
      await refresh();
      notify("Your bus is listed and ready for bookings.");
    } catch (error) {
      notify(getErrorMessage(error), "error");
    }
  }

  async function openManifest(bus) {
    setManifestBus(bus);
    setManifest(null);
    setManifestError("");
    setManifestLoading(true);
    try {
      setManifest(await operatorApi.manifest(bus.id));
    } catch (error) {
      setManifestError(getErrorMessage(error));
    } finally {
      setManifestLoading(false);
    }
  }

  async function saveEdit(details) {
    setSavingEdit(true);
    try {
      await operatorApi.updateBus(editingBus.id, details);
      setEditingBus(null);
      await refresh();
      notify("Schedule updated successfully.");
    } catch (error) {
      notify(getErrorMessage(error), "error");
    } finally {
      setSavingEdit(false);
    }
  }

  async function toggleCancellation(bus) {
    const nextStatus = bus.status === "scheduled" ? "cancelled" : "scheduled";
    const action = nextStatus === "cancelled" ? "cancel this trip" : "reinstate this trip";
    if (!window.confirm(`Are you sure you want to ${action}?`)) return;
    setBusyBusId(bus.id);
    try {
      await operatorApi.updateBus(bus.id, { status: nextStatus });
      await refresh();
      notify(nextStatus === "cancelled" ? "Trip cancelled. Existing bookings were cancelled and full refunds initiated." : "Trip reinstated.");
    } catch (error) {
      notify(getErrorMessage(error), "error");
    } finally {
      setBusyBusId(null);
    }
  }

  if (user?.role !== "operator") {
    return <section className="operator-access-message" role="alert">Bus listing is for registered Bus Operators. Browse buses or sign up as an operator.</section>;
  }

  return <section className="operator-dashboard">
    <header className="operator-dashboard-header">
      <div><span className="operator-eyebrow">OPERATOR PORTAL</span><h1>Manage Your Buses</h1><p>Welcome, {user?.name || "operator"}. Add buses, check seats, and view passenger bookings.</p></div>
      <div className="operator-header-actions"><button className="operator-button operator-button-muted" onClick={() => refresh()}><RefreshCw size={15} />Refresh</button><button className="operator-button operator-button-primary" onClick={() => setShowCreate(true)}><Plus size={17} />Add New Bus</button></div>
    </header>

    <div className="operator-kpis">
      <article><span className="operator-kpi-icon"><BusFront size={18} /></span><div><small>Total buses listed</small><strong>{buses.length}</strong><span>Active routes listed</span></div></article>
      <article><span className="operator-kpi-icon"><Users size={18} /></span><div><small>Active seat capacity</small><strong>{totals.capacity.toLocaleString("en-IN")}</strong><span>Seats across all buses</span></div></article>
      <article><span className="operator-kpi-icon"><TicketCheck size={18} /></span><div><small>Confirmed bookings</small><strong>{totals.confirmedBookings.toLocaleString("en-IN")}</strong><span>Paid passenger bookings</span></div></article>
      <article className="operator-kpi-revenue"><span className="operator-kpi-icon"><CircleDollarSign size={18} /></span><div><small>Gross revenue</small><strong>{money(totals.revenue)}</strong><span>Confirmed fares</span></div></article>
    </div>

    <div className="operator-fleet-heading"><div><span className="operator-eyebrow">YOUR SCHEDULES</span><h2>Your Listed Buses</h2></div><div className="operator-layout-toggle" aria-label="Fleet layout"><button aria-label="Card view" aria-pressed={layout === "cards"} className={layout === "cards" ? "active" : ""} onClick={() => setLayout("cards")}><LayoutGrid size={17} /></button><button aria-label="Table view" aria-pressed={layout === "table"} className={layout === "table" ? "active" : ""} onClick={() => setLayout("table")}><List size={17} /></button></div></div>
    <div className="operator-filters">
      <label className="operator-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search route or bus number" aria-label="Search route or bus number" /></label>
      <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option></select>
      <select aria-label="Filter by bus type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="all">All bus types</option><option value="sleeper">AC Sleeper</option><option value="seater">Seater</option><option value="semi-sleeper">Semi-Sleeper</option></select>
      <span className="operator-result-count">{filteredBuses.length} {filteredBuses.length === 1 ? "bus" : "buses"}</span>
    </div>

    {loading && !buses.length ? <div className="operator-loading"><LoaderCircle className="operator-spin" />Loading your fleet…</div>
      : filteredBuses.length === 0 ? <div className="operator-empty"><span><BusFront size={23} /></span><h3>{buses.length ? "No buses match these filters" : "No buses listed yet"}</h3><p>{buses.length ? "Try a different search or filter." : "Click '+ Add New Bus' to publish your first bus route."}</p>{!buses.length && <button className="operator-button operator-button-primary" onClick={() => setShowCreate(true)}><Plus size={16} />Add New Bus</button>}</div>
        : layout === "cards" ? <div className="operator-bus-grid">{filteredBuses.map((bus) => <BusCard key={bus.id} bus={bus} onManifest={openManifest} onEdit={setEditingBus} onCancel={toggleCancellation} actionBusy={busyBusId === bus.id} />)}</div>
          : <div className="operator-table-wrap"><table className="operator-table"><thead><tr><th>Bus / operator</th><th>Route &amp; schedule</th><th>Type</th><th>Fare</th><th>Seat status</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filteredBuses.map((bus) => <tr key={bus.id}>
            <td><strong>{bus.bus_number || "Registration pending"}</strong><small>{bus.operator_name}</small></td>
            <td><strong>{bus.origin} → {bus.destination}</strong><small>{displayDate(bus.departure_time)} · Arrives {displayDate(bus.arrival_time)}</small></td>
            <td><span className="operator-type-badge">{bus.bus_type}</span></td>
            <td><strong>{money(bus.price_inr)}</strong></td>
            <td><SeatProgress bus={bus} /></td>
            <td><StatusPill status={bus.status} /></td>
            <td><div className="operator-table-actions"><button className="operator-icon-button" title="View manifest" aria-label="View manifest" onClick={() => openManifest(bus)}><Users size={16} /></button><button className="operator-icon-button" title="Edit bus" aria-label="Edit bus" onClick={() => setEditingBus(bus)}><Pencil size={16} /></button><button className="operator-icon-button" title={bus.status === "scheduled" ? "Cancel trip" : "Reinstate trip"} aria-label={bus.status === "scheduled" ? "Cancel trip" : "Reinstate trip"} onClick={() => toggleCancellation(bus)}><CalendarClock size={16} /></button></div></td>
          </tr>)}</tbody></table></div>}

    {showCreate && <CreateBusModal operator={user} onClose={() => setShowCreate(false)} onSubmit={createBus} />}
    {editingBus && <EditBusModal bus={editingBus} onClose={() => setEditingBus(null)} onSave={saveEdit} busy={savingEdit} />}
    {manifestBus && <ManifestModal bus={manifestBus} onClose={() => setManifestBus(null)} manifest={manifest} loading={manifestLoading} error={manifestError} />}
  </section>;
}
