import { BusFront, LogOut, Plus, Ticket, UserRound } from "lucide-react";
import { ChaloBusMark } from "./ChaloLogo.jsx";

export default function Navbar({ user, page, onNavigate, onLogout, activeHoldCount }) {
  const nav = [
    { id: "browse", label: "Browse buses", compactLabel: "Browse", icon: BusFront },
    { id: "bookings", label: "My bookings", compactLabel: "Bookings", icon: Ticket },
    { id: "studio", label: "Operator Studio", compactLabel: "Studio", icon: BusFront },
  ].filter((item) => item.id !== "studio" || user?.role === "operator");
  return (
    <header className={`topbar ${page === "studio" ? "operator-portal-topbar" : ""}`}>
      <div className="topbar-inner">
        <button className="brand-lockup" onClick={() => onNavigate("browse")} aria-label="CHALO home"><ChaloBusMark className="h-8 w-auto shrink-0 object-contain" /><span className="brand-word">CHALO<span>!</span></span></button>
        <nav className="main-nav" aria-label="Main navigation">
          {nav.map(({ id, label, compactLabel, icon: Icon }) => <button key={id} aria-current={page === id ? "page" : undefined} className={`nav-link ${page === id ? "active" : ""}`} onClick={() => onNavigate(id)}>{id === "studio" ? <span className="nav-operator-icon"><Icon size={16} /><i><Plus size={8} /></i></span> : <Icon size={16} />}<span className="nav-label nav-label-full">{label}</span><span className="nav-label nav-label-compact">{compactLabel}</span>{id === "bookings" && activeHoldCount > 0 && <b className="nav-count">{activeHoldCount}</b>}</button>)}
        </nav>
        <div className="user-actions"><div className="user-pill" aria-label={user?.email || user?.name || "Traveller"}><span className="avatar">{(user?.name || user?.email || "T").charAt(0).toUpperCase()}</span><span className="user-name">{user?.name || user?.email?.split("@")[0] || "Traveller"}</span><span className="user-email">{user?.email}</span><UserRound className="user-profile-icon" size={14} /></div><button className="logout-button" onClick={onLogout} aria-label="Log out"><LogOut size={17} /><span>Log out</span></button></div>
      </div>
    </header>
  );
}
