import { useMemo, useState } from "react";
import { ArrowRight, BusFront, Clock3, IndianRupee, MapPin, X } from "lucide-react";

const initialForm = { route_name: "", origin: "", destination: "", bus_type: "AC Sleeper 2+1", departure_time: "", price_inr: "899", total_seats: "36" };

export default function CreateBusModal({ onClose, onSubmit }) {
  const [form, setForm] = useState(initialForm);
  const [busy, setBusy] = useState(false);
  const previewName = useMemo(() => form.route_name || `${form.origin || "Origin"} → ${form.destination || "Destination"}`, [form]);
  function update(event) { setForm((current) => ({ ...current, [event.target.name]: event.target.value })); }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await onSubmit({ ...form, price_inr: Number(form.price_inr), total_seats: Number(form.total_seats) });
    } finally { setBusy(false); }
  }
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="modal-card create-dialog" role="dialog" aria-modal="true" aria-labelledby="create-heading">
        <button className="modal-close" aria-label="Close dialog" onClick={onClose}><X size={20} /></button>
        <div className="create-heading"><span className="create-icon"><BusFront size={20} /></span><div><span className="modal-kicker">OPERATOR STUDIO</span><h2 id="create-heading">Launch your route.</h2></div></div>
        <div className="create-layout">
          <form className="route-form" onSubmit={submit}>
            <label>Route name<input required name="route_name" value={form.route_name} onChange={update} placeholder="Ongole → Hyderabad Midnight Express" /></label>
            <div className="form-two-col"><label>Origin<input required name="origin" value={form.origin} onChange={update} placeholder="Ongole" /></label><label>Destination<input required name="destination" value={form.destination} onChange={update} placeholder="Hyderabad" /></label></div>
            <label>Bus type<select name="bus_type" value={form.bus_type} onChange={update}><option>AC Sleeper 2+1</option><option>Volvo Semi-Sleeper</option><option>EV Express</option><option>Non-AC Seater</option></select></label>
            <div className="form-two-col"><label>Departure time<input required type="datetime-local" name="departure_time" value={form.departure_time} onChange={update} /></label><label>Ticket price (₹)<input required type="number" min="1" name="price_inr" value={form.price_inr} onChange={update} /></label></div>
            <label>Total seats<input required type="number" min="1" max="100" name="total_seats" value={form.total_seats} onChange={update} /></label>
            <button disabled={busy} className="button button-primary full-button" type="submit">{busy ? "Launching..." : "Launch route"}<ArrowRight size={17} /></button>
          </form>
          <aside className="route-preview"><span className="preview-label">LIVE PREVIEW</span><div className="preview-bus"><BusFront size={18} /><span>{form.bus_type}</span></div><h3>{previewName}</h3><div className="preview-stops"><span><MapPin size={14} />{form.origin || "Origin"}</span><ArrowRight size={14} /><span><MapPin size={14} />{form.destination || "Destination"}</span></div><div className="preview-meta"><span><Clock3 size={14} />{form.departure_time ? new Date(form.departure_time).toLocaleString() : "Departure time"}</span><span><IndianRupee size={14} />{Number(form.price_inr || 0).toLocaleString("en-IN")} / seat</span></div><div className="preview-capacity"><span>Available on launch</span><strong>{form.total_seats || 0} seats</strong></div><div className="preview-bar" /></aside>
        </div>
      </section>
    </div>
  );
}
