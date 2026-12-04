import {
  BadgeCheck,
  BedDouble,
  BusFront,
  Clock3,
  GraduationCap,
  Headset,
  MapPinned,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  TicketCheck,
  Zap,
} from "lucide-react";
import "./BrowseDiscovery.css";

const popularRoutes = [
  ["Hyderabad", "Bengaluru"],
  ["Kadapa", "Bengaluru"],
  ["Bengaluru", "Chennai"],
];

const benefits = [
  { icon: BedDouble, title: "360° Bus Interior Preview", text: "Inspect sleeper berths and cabin comfort before you book." },
  { icon: Sparkles, title: "New Bus Filter", text: "Spot brand-new coaches added to routes this season." },
  { icon: ShieldCheck, title: "Bus Safety Checks", text: "Verified operators and sanitized coaches." },
  { icon: BusFront, title: "6,200+ Bus Partners", text: "Trusted operators connect more than 1,500 towns and cities." },
  { icon: Zap, title: "Fastest Bus Booking", text: "Live seat locks help prevent double booking." },
  { icon: RefreshCcw, title: "Instant Refund", text: "Hassle-free cancellations, clear refund estimates and quick seat release." },
  { icon: Headset, title: "24/7 Customer Support", text: "Round-the-clock live help before and during your journey." },
];

export default function BrowseDiscovery({
  onChooseRoute,
  onShowAll,
  activePromoCode,
  onApplyPromo,
  firstRideEligibilityKnown,
  firstRideEligible,
  signedIn,
}) {
  const firstRideMessage = !signedIn
    ? "Sign in to use FIRSTCHALO."
    : !firstRideEligibilityKnown
      ? "Checking your booking history..."
      : firstRideEligible
        ? "Use this code when you book."
        : "FIRSTCHALO is valid only on your first confirmed ride.";

  function applyOfferWithKeyboard(event, code) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onApplyPromo(code);
    }
  }

  return (
    <section className="browse-discovery">
      <div className="quick-routes">
        <div><span className="discovery-eyebrow">POPULAR ROUTES</span><h2>Where will you go?</h2></div>
        <div className="quick-route-list">
          {popularRoutes.map(([origin, destination]) => <button key={`${origin}-${destination}`} onClick={() => onChooseRoute(origin, destination)}>
            <span>{origin}</span><b>→</b><span>{destination}</span>
          </button>)}
          <button className="quick-route-all" onClick={onShowAll}>Show All Routes <TicketCheck size={14} /></button>
        </div>
      </div>

      <section className="offers-section" aria-labelledby="offers-heading">
        <div className="discovery-section-heading"><div><span className="discovery-eyebrow">GOOD TRIPS, BETTER DEALS</span><h2 id="offers-heading">Offers made for the road</h2></div></div>
        <div className="offer-grid">
          <article
            className={`offer-card student-offer ${activePromoCode === "STUDENT10" ? "pass-applied promo-applied" : ""}`}
            role="button"
            tabIndex={0}
            aria-pressed={activePromoCode === "STUDENT10"}
            aria-label={`${activePromoCode === "STUDENT10" ? "Remove" : "Select"} STUDENT10 Student Pass; verification required`}
            onClick={() => onApplyPromo("STUDENT10")}
            onKeyDown={(event) => applyOfferWithKeyboard(event, "STUDENT10")}
          >
            <span className="offer-icon"><GraduationCap size={21} /></span><span className="offer-label">CHALO STUDENT PASS</span>
            <h3>Flat 10% OFF on every bus booking for college students</h3>
            <p>Save on your next trip with code <strong>STUDENT10</strong>.</p>
            <span className="student-pass-toggle">
              {activePromoCode === "STUDENT10" ? <BadgeCheck size={15} /> : <Sparkles size={15} />}
              {activePromoCode === "STUDENT10" ? "Student Pass selected · Verify at checkout · Remove" : "Select Student Pass (STUDENT10)"}
            </span>
          </article>
          <article
            className={`offer-card first-trip-offer promo-offer ${activePromoCode === "FIRSTCHALO" && firstRideEligible ? "promo-applied" : ""} ${firstRideEligibilityKnown && !firstRideEligible ? "promo-ineligible" : ""}`}
            role="button"
            tabIndex={0}
            aria-pressed={activePromoCode === "FIRSTCHALO" && firstRideEligible}
            aria-label={`${firstRideMessage} FIRSTCHALO, flat 150 rupees off`}
            onClick={() => onApplyPromo("FIRSTCHALO")}
            onKeyDown={(event) => applyOfferWithKeyboard(event, "FIRSTCHALO")}
          >
            <span className="offer-icon"><TicketCheck size={20} /></span><span className="offer-label">FIRST TRIP</span>
            <h3>Save up to ₹150 on your first ride</h3>
            <p>{firstRideMessage}</p><span className="promo-code">{activePromoCode === "FIRSTCHALO" && firstRideEligible ? "FIRSTCHALO applied · Remove" : firstRideEligible ? "Apply FIRSTCHALO · Flat ₹150 off" : "FIRSTCHALO unavailable"} <Sparkles size={12} /></span>
          </article>
          <article
            className={`offer-card weekend-offer promo-offer ${activePromoCode === "WEEKEND20" ? "promo-applied" : ""}`}
            role="button"
            tabIndex={0}
            aria-pressed={activePromoCode === "WEEKEND20"}
            aria-label={`${activePromoCode === "WEEKEND20" ? "Remove" : "Apply"} WEEKEND20, 15 percent off up to 200 rupees`}
            onClick={() => onApplyPromo("WEEKEND20")}
            onKeyDown={(event) => applyOfferWithKeyboard(event, "WEEKEND20")}
          >
            <span className="offer-icon"><MapPinned size={20} /></span><span className="offer-label">WEEKEND GETAWAY</span>
            <h3>Make the weekend trip count</h3>
            <p>Get 15% off up to ₹200 on Saturday/Sunday travel dates (IST).</p><span className="promo-code">{activePromoCode === "WEEKEND20" ? "WEEKEND20 applied · Remove" : "Apply WEEKEND20 · 15% off"} <Clock3 size={12} /></span>
          </article>
        </div>
      </section>

      <section className="why-chalo" aria-labelledby="why-heading">
        <div className="discovery-section-heading"><div><span className="discovery-eyebrow">MADE FOR THE MILES AHEAD</span><h2 id="why-heading">Why choose CHALO?</h2></div><p>More comfort, clear prices and a smoother trip from start to finish.</p></div>
        <div className="benefit-grid">
          {benefits.map(({ icon: Icon, title, text }) => <article className="benefit-card" key={title}><span><Icon size={19} /></span><div><h3>{title}</h3><p>{text}</p></div></article>)}
        </div>
      </section>
    </section>
  );
}
