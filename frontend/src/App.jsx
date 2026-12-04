import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, BusFront, CircleHelp, ShieldCheck, TicketCheck } from "lucide-react";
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
import OperatorDashboard from "./components/OperatorDashboard.jsx";
import ActiveHoldBanner from "./components/ActiveHoldBanner.jsx";
import BrowseDiscovery from "./components/BrowseDiscovery.jsx";
import ChatAssistant from "./components/ChatAssistant.jsx";

const academicEmailSuffixes = [".edu", ".ac.in", ".edu.in", ".res.in"];
const genericEmailDomains = new Set(["gmail.com", "yahoo.com", "outlook.com", "hotmail.com"]);

function isAcademicEmail(email) {
  const normalized = String(email || "").trim().toLowerCase();
  const separator = normalized.lastIndexOf("@");
  if (separator <= 0) return false;
  const domain = normalized.slice(separator + 1);
  return !genericEmailDomains.has(domain)
    && academicEmailSuffixes.some((suffix) => domain.endsWith(suffix));
}

async function fingerprintStudentVerification(userId, type, identifier) {
  if (!window.crypto?.subtle) return null;
  const value = `${userId}:${type}:${identifier.trim().toLowerCase()}`;
  const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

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

function isBookableBus(bus, now = Date.now()) {
  const departureTime = new Date(bus.departure_time).getTime();
  return String(bus.status || "").toLowerCase() !== "cancelled"
    && Number.isFinite(departureTime)
    && departureTime > now;
}

function localDepartureDate(value) {
  const departure = new Date(value);
  if (Number.isNaN(departure.getTime())) return "";
  const year = departure.getFullYear();
  const month = String(departure.getMonth() + 1).padStart(2, "0");
  const day = String(departure.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const savedUser = JSON.parse(localStorage.getItem("chalo_user") || "null");
      return savedUser ? { ...savedUser, student_verified: false } : null;
    } catch { return null; }
  });
  const [showWelcomeOverlay, setShowWelcomeOverlay] = useState(false);
  const [page, setPage] = useState("browse");
  const [buses, setBuses] = useState([]);
  const [holds, setHolds] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [bookingsLoaded, setBookingsLoaded] = useState(false);
  const [bookingHistoryAvailable, setBookingHistoryAvailable] = useState(false);
  const [busError, setBusError] = useState("");
  const [filters, setFilters] = useState({ origin: "", destination: "", type: "All", date: "" });
  const [showAllRoutes, setShowAllRoutes] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [selectedBus, setSelectedBus] = useState(null);
  const [currentTime, setCurrentTime] = useState(Date.now);
  const [toast, setToast] = useState(null);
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
      setBookingHistoryAvailable(true);
    } catch (error) {
      setBookingHistoryAvailable(false);
      notify(getErrorMessage(error), "error");
    } finally {
      setBookingsLoaded(true);
    }
  }, [notify, user]);

  const refreshAll = useCallback(
    () => Promise.all([refreshBuses(), refreshBookings()]),
    [refreshBookings, refreshBuses],
  );

  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;
    authApi.me().then((profile) => {
      if (!active) return;
      localStorage.setItem("chalo_user", JSON.stringify(profile));
      setUser(profile);
    }).catch((error) => {
      if (active) notify(getErrorMessage(error), "error");
    });
    return () => { active = false; };
  }, [notify, user?.id]);

  useEffect(() => { refreshBuses(); }, [refreshBuses]);
  useEffect(() => { refreshBookings(); }, [refreshBookings]);
  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!user) return undefined;
    const timer = window.setInterval(() => {
      refreshBuses();
      refreshBookings();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [refreshBookings, refreshBuses, user]);

  useEffect(() => {
    if (selectedBus && !isBookableBus(selectedBus, currentTime)) {
      setSelectedBus(null);
      notify("This route's departure time has passed and is no longer available for booking.", "error");
    }
  }, [currentTime, notify, selectedBus]);

  useEffect(() => {
    if (page === "studio" && user?.role !== "operator") {
      setPage("browse");
      notify("Bus listing is for registered Bus Operators. Browse buses or sign up as an operator.");
    }
  }, [page, user?.role, notify]);

  const visibleBuses = useMemo(() => buses.filter((bus) => {
    if (!isBookableBus(bus, currentTime)) return false;
    const matchesOrigin = showAllRoutes || !filters.origin || (bus.origin || "").toLowerCase().includes(filters.origin.toLowerCase());
    const matchesDestination = showAllRoutes || !filters.destination || (bus.destination || "").toLowerCase().includes(filters.destination.toLowerCase());
    const matchesDate = !filters.date || localDepartureDate(bus.departure_time) === filters.date;
    const busType = (bus.bus_type || "").toLowerCase();
    const isSleeper = busType.includes("sleeper") && !busType.includes("semi-sleeper");
    const matchesType = filters.type === "All"
      || (filters.type === "Sleeper" && isSleeper)
      || (filters.type === "Seater" && busType.includes("seater") && !busType.includes("semi-sleeper"))
      || (filters.type === "Semi-Sleeper" && busType.includes("semi-sleeper"));
    return matchesOrigin && matchesDestination && matchesType && matchesDate;
  }), [buses, currentTime, filters, showAllRoutes]);
  const confirmedBookingCount = bookings.filter(
    (booking) => (booking.status || "").toUpperCase() === "CONFIRMED",
  ).length;
  const firstRideEligible = bookingHistoryAvailable && confirmedBookingCount === 0;
  const searchActive = showAllRoutes
    || Boolean(filters.origin.trim() && filters.destination.trim())
    || Boolean(filters.date);
  const routeHeading = filters.origin.trim() && filters.destination.trim()
    ? `${filters.origin} to ${filters.destination}`
    : "All upcoming buses";
  const dateHeading = filters.date
    ? new Date(`${filters.date}T00:00:00`).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    })
    : "";
  const resultsHeading = dateHeading
    ? `${routeHeading} · ${dateHeading}`
    : showAllRoutes
      ? "All buses"
      : routeHeading;

  useEffect(() => {
    if (promoCode === "FIRSTCHALO" && bookingHistoryAvailable && confirmedBookingCount > 0) {
      setPromoCode("");
    }
  }, [bookingHistoryAvailable, confirmedBookingCount, promoCode]);

  function applyBrowsePromo(code) {
    if (code === "FIRSTCHALO") {
      if (!user) {
        notify("Sign in to use FIRSTCHALO.", "error");
        return;
      }
      if (!bookingHistoryAvailable) {
        notify("Checking your booking history. Please try FIRSTCHALO again in a moment.", "error");
        return;
      }
      if (confirmedBookingCount > 0) {
        notify("FIRSTCHALO is valid only on your first confirmed ride.", "error");
        return;
      }
    }
    setPromoCode((current) => current === code ? "" : code);
  }

  function navigateTo(nextPage) {
    if (nextPage === "studio" && user?.role !== "operator") {
      setPage("browse");
      notify("Bus listing is for registered Bus Operators. Browse buses or sign up as an operator.");
      return;
    }
    setPage(nextPage);
  }

  const visiblePage = page === "studio" && user?.role !== "operator" ? "browse" : page;

  function onAuthenticated(response, fallbackUser) {
    const data = response?.data || response || {};
    const token = data.access_token || data.token;
    if (!token) throw new Error("Authentication response did not include a token.");
    const signedIn = data.user || fallbackUser;
    localStorage.setItem("chalo_token", token);
    localStorage.setItem("chalo_user", JSON.stringify(signedIn));
    setBookings([]);
    setBookingsLoaded(false);
    setBookingHistoryAvailable(false);
    setPromoCode("");
    setUser(signedIn);
    setPage(signedIn?.role === "operator" ? "studio" : "browse");
    setShowWelcomeOverlay(true);
  }

  async function handleAuth(mode, values) {
    try {
      const response = mode === "register" ? await authApi.register(values) : await authApi.login(values);
      onAuthenticated(response, {
        name: values.name || values.email.split("@")[0],
        email: values.email,
        role: values.role || "customer",
        company_name: values.company_name,
      });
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
    setBookingHistoryAvailable(false);
    setPromoCode("");
    setPage("browse");
    notify("You have been logged out.");
  }

  async function startHold(bus, seatNumbers) {
    try {
      if (!isBookableBus(bus)) {
        throw new Error("Cannot book a bus whose departure time has already passed");
      }
      const hold = await busApi.hold(bus.id, seatNumbers);
      await Promise.all([refreshBuses(), refreshBookings()]);
      notify(`${seatNumbers.length} seat${seatNumbers.length === 1 ? "" : "s"} held for 2:00.`);
      return hold;
    } catch (error) {
      notify(getErrorMessage(error), "error");
      throw error;
    }
  }

  function openSeatPicker(bus) {
    const now = Date.now();
    setCurrentTime(now);
    if (!isBookableBus(bus, now)) {
      notify("This route's departure time has passed and is no longer available for booking.", "error");
      return;
    }
    setSelectedBus(bus);
  }

  async function confirmHold(holdId, key, details) {
    try {
      const booking = await bookingApi.confirm(holdId, key, details);
      if (details?.promo_code === "STUDENT10") {
        const verifiedUser = { ...user, student_verified: true };
        localStorage.setItem("chalo_user", JSON.stringify(verifiedUser));
        setUser(verifiedUser);
        const academicEmail = [details.contact_email, user?.email].find(isAcademicEmail);
        const verificationType = academicEmail ? "academic_email" : details.student_id ? "college_id" : null;
        const identifier = academicEmail || details.student_id;
        if (verificationType && identifier && user?.id) {
          try {
            const fingerprint = await fingerprintStudentVerification(user.id, verificationType, identifier);
            if (!fingerprint) throw new Error("Secure local verification storage is unavailable.");
            localStorage.setItem(`chalo_student_verification_${user.id}`, JSON.stringify({
              userId: user.id,
              verificationType,
              identifierFingerprint: fingerprint,
            }));
          } catch {
            notify("Student verification is saved to your account, but this device could not save its local verification reference.", "error");
          }
        }
      }
      await Promise.all([refreshBuses(), refreshBookings()]);
      return booking;
    } catch (error) {
      notify(getErrorMessage(error), "error");
      throw error;
    }
  }

  async function resetStudentPassVerification() {
    const profile = await authApi.resetStudentVerification();
    localStorage.removeItem(`chalo_student_verification_${profile.id}`);
    localStorage.setItem("chalo_user", JSON.stringify(profile));
    setUser(profile);
    notify("Student Pass verification reset. Please verify again before applying STUDENT10.");
    return profile;
  }

  function resumeHold(hold) {
    const bus = buses.find((item) => String(item.id) === String(hold.bus_id));
    if (!bus || !isBookableBus(bus)) {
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

  async function submitRideFeedback(bookingId, details) {
    const feedback = await bookingApi.submitFeedback(bookingId, details);
    await refreshBookings();
    notify("Thanks for sharing your ride feedback.");
    return feedback;
  }

  if (!user) return <><AuthPage onSubmit={handleAuth} onForgotPassword={handleForgotPassword} onResetPassword={handleResetPassword} /><ChatAssistant role="customer" /><Toast toast={toast} onClose={() => setToast(null)} /></>;

  return (
    <div className="app-shell">
      <Navbar user={user} page={visiblePage} onNavigate={navigateTo} onLogout={logout} activeHoldCount={holds.length} />
      {visiblePage === "browse" ? (
        <main>
          <HeroBanner
            buses={buses}
            filters={filters}
            setFilters={setFilters}
            onRefresh={refreshBuses}
            onSearchChange={(key, value) => {
              const clearingDateForBroadResults = key === "date"
                && !value
                && !filters.origin.trim()
                && !filters.destination.trim();
              setShowAllRoutes(clearingDateForBroadResults);
            }}
            onSearch={() => setShowAllRoutes(false)}
          />
          {!searchActive ? (
            <section className="content-wrap">
              <BrowseDiscovery
                onChooseRoute={(origin, destination) => {
                  setShowAllRoutes(false);
                  setFilters((current) => ({ ...current, origin, destination }));
                }}
                onShowAll={() => {
                  setFilters((current) => ({ ...current, origin: "", destination: "" }));
                  setShowAllRoutes(true);
                }}
                activePromoCode={promoCode}
                firstRideEligibilityKnown={bookingHistoryAvailable}
                firstRideEligible={firstRideEligible}
                signedIn={Boolean(user)}
                onApplyPromo={applyBrowsePromo}
              />
            </section>
          ) : (
            <section className="content-wrap browse-section">
              <div className="section-heading">
                <div><p className="eyebrow">LIVE ROUTES</p><h2>{resultsHeading}</h2><p className="section-subtitle">{visibleBuses.length} {visibleBuses.length === 1 ? "bus" : "buses"} match your search.</p></div>
                <div className="browse-result-actions">
                  <div className="route-count"><TicketCheck size={17} /> {visibleBuses.length} {visibleBuses.length === 1 ? "bus" : "buses"}</div>
                  {!showAllRoutes && <button className="browse-show-all" onClick={() => {
                    setFilters((current) => ({ ...current, origin: "", destination: "" }));
                    setShowAllRoutes(true);
                  }}>Show All Routes</button>}
                  <button className="browse-show-all" onClick={() => {
                    setFilters((current) => ({ ...current, origin: "", destination: "", date: "" }));
                    setShowAllRoutes(false);
                  }}>Change search</button>
                </div>
              </div>
              {loading && buses.length === 0 ? <div className="bus-grid">{[1, 2, 3, 4, 5, 6].map((item) => <div className="skeleton-card" key={item}><div /><div /><div /></div>)}</div>
                : busError ? <div className="inline-error"><CircleHelp size={19} /><span>{busError}</span><button className="text-button" onClick={refreshBuses}>Try again</button></div>
                  : visibleBuses.length ? <div className="bus-grid">{visibleBuses.map((bus) => <BusCard key={bus.id} bus={bus} onHold={() => openSeatPicker(bus)} />)}</div>
                    : <EmptyState
                      title="No buses found for this route"
                      message="Check the city names or try another popular route."
                      actionLabel="Change search"
                      onAction={() => {
                        setFilters((current) => ({ ...current, origin: "", destination: "", date: "" }));
                        setShowAllRoutes(false);
                      }}
                    />}
            </section>
          )}
          <footer className="site-footer"><span className="footer-brand"><ChaloBusMark className="h-7 w-auto shrink-0 object-contain" />CHALO!</span><span>Your next destination is just a booking away.</span><span>Made for the miles ahead <ArrowRight size={14} /></span></footer>
        </main>
      ) : visiblePage === "bookings" ? (
        <main className="content-wrap page-content"><MyBookings holds={holds} bookings={bookings} loading={!bookingsLoaded} user={user} onBrowse={() => setPage("browse")} onResumeHold={resumeHold} onCancelHold={cancelHold} onCancelBooking={cancelBooking} onSubmitFeedback={submitRideFeedback} notify={notify} /></main>
      ) : (
        <main className="operator-page"><OperatorDashboard user={user} notify={notify} /></main>
      )}
      {selectedBus && <HoldModal bus={selectedBus} user={user} promoCode={promoCode} firstRideEligibilityKnown={bookingHistoryAvailable} firstRideEligible={firstRideEligible} onApplyPromo={setPromoCode} onClose={() => setSelectedBus(null)} onCreateHold={startHold} onConfirm={confirmHold} onCancel={cancelHold} onResetStudentVerification={resetStudentPassVerification} notify={notify} />}
      <ActiveHoldBanner holds={holds} onResume={resumeHold} onRelease={cancelHold} onRefresh={refreshAll} />
      <ChatAssistant
        role={user.role === "operator" ? "operator" : "customer"}
        hidden={Boolean(selectedBus)}
        hasActiveHolds={holds.some((hold) => (hold.status || "ACTIVE").toUpperCase() === "ACTIVE")}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
      {showWelcomeOverlay && <WelcomeJourneyOverlay userName={user?.name} onComplete={() => setShowWelcomeOverlay(false)} />}
    </div>
  );
}
