import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownUp, ArrowRight, BusFront, CircleHelp, Plus, ShieldCheck, TicketCheck } from "lucide-react";
import { authApi, bookingApi, busApi, getErrorMessage } from "./api.js";
import { formatPnr } from "./bookingUtils.js";
import { ChaloBusMark } from "./components/ChaloLogo.jsx";
import AuthPage from "./components/AuthPage.jsx";
import WelcomeJourneyOverlay from "./components/WelcomeJourneyOverlay.jsx";
import Navbar from "./components/Navbar.jsx";
import HeroBanner from "./components/HeroBanner.jsx";
import BusCard from "./components/BusCard.jsx";
import HoldModal from "./components/HoldModal.jsx";
import MyBookings from "./components/MyBookings.jsx";
import CreateBusModal from "./components/CreateBusModal.jsx";
import ActiveHoldBanner from "./components/ActiveHoldBanner.jsx";
import ListedRoutes from "./components/ListedRoutes.jsx";

function Toast({ toast, onClose }) {
  if (!toast) return null;
  return (
    <div className={`toast toast-${toast.type || "success"}`} role="status">
      {toast.type === "error" ? <CircleHelp size={18} /> : <ShieldCheck size={18} />}
      <span>{toast.message}</span>
      <button className="toast-close" aria-label="Dismiss notification" onClick={onClose}>×</button>
    </div>
  );
}

function EmptyState({ title, message, actionLabel, onAction }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><BusFront size={24} /></span>
      <h3>{title}</h3>
      <p>{message}</p>
      {actionLabel && <button className="button button-outline small-button" onClick={onAction}>{actionLabel}<ArrowRight size={14} /></button>}
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("chalo_user") || "null"); } catch { return null; }
  });
  const [showWelcomeOverlay, setShowWelcomeOverlay] = useState(false);
  const [page, setPage] = useState("browse");
  const [buses, setBuses] = useState([]);
  const [holds, setHolds] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [bookingsLoaded, setBookingsLoaded] = useState(false);
  const [busError, setBusError] = useState("");
  const [filters, setFilters] = useState({ origin: "", destination: "", type: "All" });
  const [selectedPlace, setSelectedPlace] = useState("");
  const [selectedBus, setSelectedBus] = useState(null);
  const [toast, setToast] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const notify = useCallback((message, type = "success") => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 4200);
  }, []);

  const refreshBuses = useCallback(async () => {
    setLoading(true);
    setBusError("");
    try {
      const routes = await busApi.list();
      setBuses(routes);
    } catch (error) {
      setBusError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshBookings = useCallback(async () => {
    if (!user) return;
    try {
      const [activeHolds, confirmed] = await Promise.all([bookingApi.holds(), bookingApi.bookings()]);
      setHolds(activeHolds);
      setBookings(confirmed);
    } catch (error) {
      notify(getErrorMessage(error), "error");
    } finally {
      setBookingsLoaded(true);
    }
  }, [notify, user]);

  const refreshAll = useCallback(
    () => Promise.all([refreshBuses(), refreshBookings()]),
    [refreshBookings, refreshBuses],
  );

  useEffect(() => { refreshBuses(); }, [refreshBuses]);
  useEffect(() => { refreshBookings(); }, [refreshBookings]);
  useEffect(() => {
    if (!user) return undefined;
    const timer = window.setInterval(() => {
      refreshBuses();
      refreshBookings();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [refreshBookings, refreshBuses, user]);

  const visibleBuses = useMemo(() => buses.filter((bus) => {
    const matchesOrigin = !filters.origin || (bus.origin || "").toLowerCase().includes(filters.origin.toLowerCase());
    const matchesDestination = !filters.destination || (bus.destination || "").toLowerCase().includes(filters.destination.toLowerCase());
    const matchesType = filters.type === "All" || (bus.bus_type || "").toLowerCase().includes(filters.type.toLowerCase());
    const matchesPlace = !selectedPlace || [bus.origin, bus.destination]
      .some((place) => (place || "").trim().toLocaleLowerCase() === selectedPlace.toLocaleLowerCase());
    return matchesOrigin && matchesDestination && matchesType && matchesPlace;
  }), [buses, filters, selectedPlace]);
  const ownRoutes = useMemo(
    () => buses.filter((bus) => String(bus.operator_id) === String(user?.id)),
    [buses, user?.id],
  );
  const listedRoutes = ownRoutes.length ? ownRoutes : buses.filter((bus) => Number(bus.available_seats) > 0);

  function choosePlace(place) {
    setSelectedPlace((current) => current.toLocaleLowerCase() === place.toLocaleLowerCase() ? "" : place);
    if (place) setFilters((current) => ({ ...current, origin: "", destination: "" }));
  }

  function onAuthenticated(response, fallbackUser) {
    const data = response?.data || response || {};
    const token = data.access_token || data.token;
    if (!token) throw new Error("Authentication response did not include a token.");
    const signedIn = data.user || fallbackUser;
    localStorage.setItem("chalo_token", token);
    localStorage.setItem("chalo_user", JSON.stringify(signedIn));
    setUser(signedIn);
    setPage("browse");
    setShowWelcomeOverlay(true);
  }

  async function handleAuth(mode, values) {
    try {
      const response = mode === "register" ? await authApi.register(values) : await authApi.login(values);
      onAuthenticated(response, { name: values.name || values.email.split("@")[0], email: values.email });
    } catch (error) { notify(getErrorMessage(error), "error"); }
  }

  async function handleForgotPassword(email) {
    try {
      await authApi.requestPasswordReset({ email });
      notify("If an account exists for that email, a verification code has been sent.");
      return true;
    } catch (error) {
      notify(getErrorMessage(error), "error");
      return false;
    }
  }

  async function handleResetPassword(email, otp, newPassword) {
    try {
      await authApi.resetPassword({ email, otp, new_password: newPassword });
      notify("Password updated! You can now log in.");
      return true;
    } catch (error) {
      notify(getErrorMessage(error), "error");
      return false;
    }
  }

  function logout() {
    localStorage.removeItem("chalo_token");
    localStorage.removeItem("chalo_user");
    setUser(null);
    setHolds([]);
    setBookings([]);
    setBookingsLoaded(false);
    setPage("browse");
    notify("You have been logged out.");
  }

  async function startHold(bus, seatNumbers) {
    try {
      const hold = await busApi.hold(bus.id, seatNumbers);
      await Promise.all([refreshBuses(), refreshBookings()]);
      notify(`${seatNumbers.length} seat${seatNumbers.length === 1 ? "" : "s"} held for 2:00.`);
      return hold;
    } catch (error) {
      notify(getErrorMessage(error), "error");
      throw error;
    }
  }

  async function confirmHold(holdId, key, details) {
    try {
      const booking = await bookingApi.confirm(holdId, key, details);
      await Promise.all([refreshBuses(), refreshBookings()]);
      return booking;
    } catch (error) {
      notify(getErrorMessage(error), "error");
      throw error;
    }
  }

  function resumeHold(hold) {
    const bus = buses.find((item) => String(item.id) === String(hold.bus_id));
    if (!bus) {
      notify("This route is no longer available. Refresh the route list and try again.", "error");
      return;
    }
    setSelectedBus({ ...bus, activeHold: hold });
  }

  async function cancelHold(holdId) {
    try {
      const result = await bookingApi.cancelHold(holdId);
      await Promise.all([refreshBuses(), refreshBookings()]);
      setSelectedBus(null);
      notify("Seat hold released.");
      return result;
    } catch (error) {
      notify(getErrorMessage(error), "error");
      return null;
    }
  }

  async function cancelBooking(bookingId, reason) {
    try {
      const result = await bookingApi.cancelBooking(bookingId, reason);
      await Promise.all([refreshBuses(), refreshBookings()]);
      const refundAmount = Number(result.refund_amount);
      const refund = new Intl.NumberFormat("en-IN", {
        minimumFractionDigits: Number.isInteger(refundAmount) ? 0 : 2,
        maximumFractionDigits: 2,
      }).format(refundAmount);
      notify(`Ticket ${formatPnr(result)} cancelled. Estimated refund: ₹${refund}.`);
      return result;
    } catch (error) { notify(getErrorMessage(error), "error"); }
  }

  async function createRoute(details) {
    try {
      await busApi.create(details);
      setShowCreate(false);
      await refreshBuses();
      notify("Your bus is listed and ready for bookings.");
    } catch (error) { notify(getErrorMessage(error), "error"); }
  }

  if (!user) return <><AuthPage onSubmit={handleAuth} onForgotPassword={handleForgotPassword} onResetPassword={handleResetPassword} /><Toast toast={toast} onClose={() => setToast(null)} /></>;

  return (
    <div className="app-shell">
      <Navbar user={user} page={page} onNavigate={setPage} onLogout={logout} activeHoldCount={holds.length} />
      {page === "browse" ? (
        <main>
          <HeroBanner buses={buses} filters={filters} selectedPlace={selectedPlace} onSelectPlace={choosePlace} setFilters={setFilters} onRefresh={refreshBuses} />
          <section className="content-wrap browse-section">
            <div className="section-heading">
              <div><p className="eyebrow">THE OPEN ROAD, YOUR WAY</p><h2>Find your next ride</h2><p className="section-subtitle">Handpicked routes. Comfortable seats. Zero booking surprises.</p></div>
              <div className="route-count"><TicketCheck size={17} /> {visibleBuses.length} {visibleBuses.length === 1 ? "route" : "routes"} available</div>
            </div>
            {loading && buses.length === 0 ? <div className="bus-grid">{[1, 2, 3, 4, 5, 6].map((item) => <div className="skeleton-card" key={item}><div /><div /><div /></div>)}</div>
              : busError ? <div className="inline-error"><CircleHelp size={19} /><span>{busError}</span><button className="text-button" onClick={refreshBuses}>Try again</button></div>
              : visibleBuses.length ? <div className="bus-grid">{visibleBuses.map((bus) => <BusCard key={bus.id} bus={bus} onHold={() => setSelectedBus(bus)} />)}</div>
              : <EmptyState
                title={buses.length ? "No routes match those filters" : "Your next ride starts here"}
                message={buses.length ? "Try another city or reset the filters to see every route." : "We couldn't find any routes right now. Refresh to check again."}
                actionLabel={buses.length ? "Reset filters" : "Refresh routes"}
                onAction={buses.length ? () => setFilters({ origin: "", destination: "", type: "All" }) : refreshBuses}
              />}
          </section>
          <footer className="site-footer"><span className="footer-brand"><ChaloBusMark className="h-7 w-auto shrink-0 object-contain" />CHALO!</span><span>Your next destination is just a booking away.</span><span>Made for the miles ahead <ArrowRight size={14} /></span></footer>
        </main>
      ) : page === "bookings" ? (
        <main className="content-wrap page-content"><MyBookings holds={holds} bookings={bookings} loading={!bookingsLoaded} onBrowse={() => setPage("browse")} onResumeHold={resumeHold} onCancelHold={cancelHold} onCancelBooking={cancelBooking} notify={notify} /></main>
      ) : (
        <main className="content-wrap page-content">
          <div className="studio-hero"><span className="eyebrow">OPERATOR STUDIO</span><h1>Your route. Your rules.</h1><p>Bring your next journey to the CHALO! marketplace.</p><button className="button button-primary" onClick={() => setShowCreate(true)}><Plus size={18} /> Launch a route</button></div>
          <section className="operator-info"><div><ArrowDownUp size={19} /><strong>Built for operators</strong><p>Set your capacity and fare. Your route goes live in the marketplace instantly.</p></div><div><ShieldCheck size={19} /><strong>Every seat accounted for</strong><p>See seats available, in checkout, and booked at a glance.</p></div></section>
          <ListedRoutes routes={listedRoutes} loading={loading && buses.length === 0} error={busError} onRefresh={refreshBuses} isFallback={ownRoutes.length === 0 && buses.length > 0} onCreate={() => setShowCreate(true)} />
        </main>
      )}
      {selectedBus && <HoldModal bus={selectedBus} user={user} onClose={() => setSelectedBus(null)} onCreateHold={startHold} onConfirm={confirmHold} onCancel={cancelHold} notify={notify} />}
      {showCreate && <CreateBusModal onClose={() => setShowCreate(false)} onSubmit={createRoute} />}
      <ActiveHoldBanner holds={holds} onResume={resumeHold} onRelease={cancelHold} onRefresh={refreshAll} />
      <Toast toast={toast} onClose={() => setToast(null)} />
      {showWelcomeOverlay && <WelcomeJourneyOverlay userName={user?.name} onComplete={() => setShowWelcomeOverlay(false)} />}
    </div>
  );
}
