import { useState } from "react";
import { ArrowRight, BusFront, Clock3, IndianRupee, MapPin, X } from "lucide-react";

const initialForm = {
  bus_number: "",
  operator_name: "",
  origin: "",
  destination: "",
  bus_type: "AC Sleeper",
  departure_time: "",
  arrival_time: "",
  price_inr: "899",
  total_seats: "32",
};

export default function CreateBusModal({ onClose, onSubmit, operator }) {
  const [form, setForm] = useState(() => ({
    ...initialForm,
    operator_name: operator?.company_name || operator?.name || "",
  }));
  const [busy, setBusy] = useState(false);
  function update(event) { setForm((current) => ({ ...current, [event.target.name]: event.target.value })); }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await onSubmit({
        ...form,
        route_name: `${form.origin} → ${form.destination}`,
        departure_time: new Date(form.departure_time).toISOString(),
        arrival_time: new Date(form.arrival_time).toISOString(),
        price_inr: Number(form.price_inr),
        total_seats: Number(form.total_seats),
      });
    } finally { setBusy(false); }
  }
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="modal-card create-dialog" role="dialog" aria-modal="true" aria-labelledby="create-heading">
        <button className="modal-close" aria-label="Close dialog" onClick={onClose}><X size={20} /></button>
        <div className="create-heading"><span className="create-icon"><BusFront size={20} /></span><div><span className="modal-kicker">OPERATOR STUDIO</span><h2 id="create-heading">Launch your route.</h2></div></div>
        <div className="create-layout">
          <form className="route-form" onSubmit={submit}>
            <label>Operator / Travels Name<input required name="operator_name" value={form.operator_name} onChange={update} placeholder="e.g. Kaveri Travels" /></label>
            <label>Bus Registration Number<input required name="bus_number" value={form.bus_number} onChange={update} placeholder="e.g. AP04CH1234" maxLength="20" /></label>
            <div className="form-two-col"><label>Origin<input required name="origin" value={form.origin} onChange={update} placeholder="Ongole" /></label><label>Destination<input required name="destination" value={form.destination} onChange={update} placeholder="Hyderabad" /></label></div>
            <label>Bus type<select name="bus_type" value={form.bus_type} onChange={update}><option>AC Sleeper</option><option>Non-AC Seater</option><option>Semi-Sleeper</option><option>Volvo Multi-Axle</option></select></label>
            <div className="form-two-col"><label>Departure time<input required type="datetime-local" name="departure_time" value={form.departure_time} onChange={update} /></label><label>Arrival time<input required type="datetime-local" name="arrival_time" value={form.arrival_time} onChange={update} /></label></div>
            <div className="form-two-col"><label>Ticket price (₹)<input required type="number" min="1" name="price_inr" value={form.price_inr} onChange={update} /></label><label>Fixed seat capacity<select name="total_seats" value={form.total_seats} onChange={update}><option value="20">20 seats</option><option value="32">32 seats</option><option value="40">40 seats</option></select></label></div>
            <button disabled={busy} className="button button-primary full-button" type="submit">{busy ? "Launching..." : "Launch route"}<ArrowRight size={17} /></button>
          </form>
          <aside className="route-preview"><span className="preview-label">LIVE PREVIEW</span><div className="preview-bus"><BusFront size={18} /><span>{form.bus_type}</span></div><h3><span className={!form.origin ? "preview-placeholder" : ""}>{form.origin || "Origin"}</span> → <span className={!form.destination ? "preview-placeholder" : ""}>{form.destination || "Destination"}</span></h3><div className="preview-stops"><span><MapPin size={14} />{form.origin || "Origin"}</span><ArrowRight size={14} /><span><MapPin size={14} />{form.destination || "Destination"}</span></div><div className="preview-meta"><span><Clock3 size={14} />{form.departure_time ? new Date(form.departure_time).toLocaleString() : "Departure time"}</span><span><IndianRupee size={14} />{Number(form.price_inr || 0).toLocaleString("en-IN")} / seat</span></div><div className="preview-capacity"><span>Registration · {form.bus_number || "Bus number"}</span><strong>{form.total_seats || 0} seats</strong></div><div className="preview-bar" /></aside>
        </div>
      </section>
    </div>
  );
}
