import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, LoaderCircle, ShieldCheck } from "lucide-react";
import { ChaloBusMark } from "./ChaloLogo.jsx";
import "./AuthPage.css";

const AUTH_ROAD_PATH = "M14 174C100 174 145 168 235 168C325 168 380 174 466 174";

function BusDrawing({ reduceMotion = false }) {
  return (
    <g className="auth-bus-drawing">
      <path d="M43-2L63-8V8L43 2Z" fill="#FDBA74" opacity=".16" />
      <path d="M-39-36h65c8 0 14 6 14 14v20h-83v-26c0-4 2-8 4-8Z" fill="#f97316" stroke="#ffcf9f" strokeWidth="2" />
      <path d="M26-34c7 1 11 6 13 13v13H26v-26Z" fill="#fb923c" stroke="#ffcf9f" strokeWidth="2" />
      <path d="M29-30c4 1 6 4 7 9H29v-9Z" fill="#bae6fd" />
      <rect x="-32" y="-30" width="17" height="13" rx="3" fill="#dbeafe" />
      <rect x="-11" y="-30" width="17" height="13" rx="3" fill="#dbeafe" />
      <rect x="10" y="-30" width="11" height="13" rx="3" fill="#dbeafe" />
      <rect x="-31" y="-13" width="12" height="3" rx="1.5" fill="#fed7aa" />
      <path d="M-39-7h78v5h-78z" fill="#fdba74" />
      <path d="M-43-3h10v5h-10z" fill="#fde68a" />
      <path d="M39-3h5v5h-5z" fill="#fde68a" />
      <circle cx="-25" cy="0" r="8" fill="#172033" stroke="#cbd5e1" strokeWidth="2" />
      <circle cx="25" cy="0" r="8" fill="#172033" stroke="#cbd5e1" strokeWidth="2" />
      <g transform="translate(-25 0)">
        <circle r="3" fill="#94a3b8" />
        <g className="auth-bus-wheel">
          <path d="M0-3v6M-3 0h6" stroke="#e2e8f0" strokeWidth="1" />
          {!reduceMotion && <animateTransform attributeName="transform" type="rotate" from="0 0 0" to="360 0 0" dur=".8s" repeatCount="indefinite" />}
        </g>
      </g>
      <g transform="translate(25 0)">
        <circle r="3" fill="#94a3b8" />
        <g className="auth-bus-wheel">
          <path d="M0-3v6M-3 0h6" stroke="#e2e8f0" strokeWidth="1" />
          {!reduceMotion && <animateTransform attributeName="transform" type="rotate" from="0 0 0" to="360 0 0" dur=".8s" repeatCount="indefinite" />}
        </g>
      </g>
      <path d="M43-1h8v3h-8z" fill="#fde68a" opacity=".8" />
    </g>
  );
}

function Tree({ x, y, scale, kind, depth, delay, duration, reduceMotion }) {
  const foliageColor = depth === "far"
    ? kind === "pine" ? "#4B697A" : "#456577"
    : kind === "pine" ? "#294D63" : "#1E3A4C";
  const trunkColor = depth === "far" ? "#385467" : "#183243";
  const foliage = kind === "pine"
    ? <path d="M0-52 14-32H8L21-14H10L24-1H-24L-10-14H-21L-8-32H-14Z" fill={foliageColor} stroke={foliageColor} strokeWidth="2" strokeLinejoin="round" />
    : <g fill={foliageColor}>
      <circle cx="0" cy="-37" r="11" />
      <circle cx="-9" cy="-27" r="10" />
      <circle cx="9" cy="-27" r="10" />
      <circle cx="0" cy="-20" r="10" />
    </g>;

  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className="auth-tree-sway">
        {!reduceMotion && <animateTransform
          attributeName="transform"
          type="rotate"
          values="-1.5 0 0;2 0 0;-1.5 0 0"
          dur={duration}
          begin={delay}
          keyTimes="0;0.5;1"
          keySplines="0.42 0 0.58 1;0.42 0 0.58 1"
          calcMode="spline"
          repeatCount="indefinite"
        />}
        <rect x="-2.5" y="-17" width="5" height="17" rx="2" fill={trunkColor} />
        {foliage}
      </g>
    </g>
  );
}

function BreezeStream({ y, duration, delay, reduceMotion }) {
  return (
    <g className="auth-breeze-stream">
      <path d={`M0 ${y}c8-7 18-7 23-1 4 5-1 10-6 8-4-1-3-5 0-6 4-1 7 0 10 2 8-5 18-6 27-2s18 5 27 1h22`} />
      <circle cx="0" cy={y} r="1.5" />
      <circle cx="103" cy={y + 2} r="1" />
      {!reduceMotion && <animateTransform
        attributeName="transform"
        type="translate"
        from="-140 0"
        to="520 0"
        dur={duration}
        begin={delay}
        calcMode="linear"
        repeatCount="indefinite"
      />}
    </g>
  );
}

function PasswordField({ label, value, onChange, autoComplete, placeholder, id, minLength = 6, hideLabel = false }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-field">
      <label className={hideLabel ? "password-field-label-hidden" : ""} htmlFor={id}>{label}</label>
      <span className="password-input-wrap">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          minLength={minLength}
          required
          value={value}
          onChange={onChange}
          placeholder={placeholder}
        />
        <button
          className="password-toggle"
          type="button"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </span>
    </div>
  );
}

export default function AuthPage({ onSubmit, onForgotPassword, onResetPassword }) {
  const [mode, setMode] = useState("login");
  const [view, setView] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "customer", company_name: "" });
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [resetAttempted, setResetAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = (event) => setReduceMotion(event.matches);
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setView("login");
    setConfirmPassword("");
    if (nextMode === "register") setForm((current) => ({ ...current, role: "customer", company_name: "" }));
  }

  function backToLogin() {
    setView("login");
    setOtp("");
    setNewPassword("");
    setConfirmNewPassword("");
    setResetAttempted(false);
  }

  async function submit(event) {
    event.preventDefault();
    if (mode === "register" && form.password !== confirmPassword) return;
    setBusy(true);
    try {
      await onSubmit(mode, {
        name: form.name,
        email: form.email,
        password: form.password,
        ...(mode === "register" ? { role: form.role, company_name: form.company_name || undefined } : {}),
      });
    } finally {
      setBusy(false);
    }
  }

  async function requestReset(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (await onForgotPassword(form.email)) {
        setOtp("");
        setView("forgot-code");
      }
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event) {
    event.preventDefault();
    setResetAttempted(true);
    if (!/^\d{6}$/.test(otp) || !newPassword || !confirmNewPassword || newPassword.length < 8 || newPassword !== confirmNewPassword) return;
    setBusy(true);
    try {
      if (await onResetPassword(form.email, otp, newPassword)) {
        setMode("login");
        setView("login");
        setForm((current) => ({ ...current, password: "" }));
        setOtp("");
        setNewPassword("");
        setConfirmNewPassword("");
        setResetAttempted(false);
      }
    } finally {
      setBusy(false);
    }
  }

  const isRecoveryView = view !== "login";
  const title = view === "forgot-code"
    ? "Verify your email."
    : view === "forgot-email"
      ? "Reset your password."
      : mode === "login"
        ? "Let's get moving."
        : "Start your next journey.";
  const subtitle = view === "forgot-code"
    ? "Enter the six-digit code and choose a new password."
    : view === "forgot-email"
      ? "We'll send a verification code if an account exists for this address."
      : mode === "login"
        ? "Log in to pick up where your next trip begins."
      : "Choose how you want to travel with CHALO!.";
  const registrationMismatch = mode === "register" && confirmPassword.length > 0 && form.password !== confirmPassword;
  const resetPasswordError = resetAttempted && (!newPassword || !confirmNewPassword)
    ? "Enter and confirm your new password."
    : newPassword.length > 0 && newPassword.length < 8
      ? "New password must be at least 8 characters."
      : confirmNewPassword.length > 0 && newPassword !== confirmNewPassword
        ? "Passwords do not match."
        : "";
  const otpError = resetAttempted && !/^\d{6}$/.test(otp) ? "Enter the 6-digit verification code." : "";

  return (
    <main className="auth-page">
      <section className="auth-story">
        <div className="auth-story-grid" />
        <div className="auth-top-brand"><ChaloBusMark className="h-8 w-auto shrink-0 object-contain" /><span className="brand-word">CHALO<span>!</span></span></div>
        <div className="auth-story-content"><span className="hero-kicker"><span className="live-dot" /> THE JOURNEY STARTS HERE</span><h1>Your next destination is just a booking away<span>.</span></h1><p>Choose your bus. Book your seat. Let's go!</p><div className="auth-route-art"><div className="art-sun" /><svg className="auth-breeze-scene" viewBox="0 0 480 188" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <defs>
              <linearGradient id="auth-breeze-gradient" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#fffaf0" stopOpacity="0" />
                <stop offset=".18" stopColor="#fffaf0" stopOpacity=".3" />
                <stop offset=".82" stopColor="#fffaf0" stopOpacity=".3" />
                <stop offset="1" stopColor="#fffaf0" stopOpacity="0" />
              </linearGradient>
            </defs>
            <BreezeStream y={22} duration="22s" delay="-4s" reduceMotion={reduceMotion} />
            <BreezeStream y={44} duration="25s" delay="-12s" reduceMotion={reduceMotion} />
            <BreezeStream y={66} duration="20s" delay="-8s" reduceMotion={reduceMotion} />
        </svg><span className="auth-art-star auth-art-star-one" /><span className="auth-art-star auth-art-star-two" /><span className="auth-art-star auth-art-star-three" /><svg className="auth-road-scene" viewBox="0 0 480 188" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <Tree x={24} y={161} scale={1.28} kind="round" depth="near" delay="-1.2s" duration="5.2s" reduceMotion={reduceMotion} />
            <Tree x={88} y={159.5} scale={1.02} kind="pine" depth="far" delay="-2.6s" duration="6.4s" reduceMotion={reduceMotion} />
            <Tree x={155} y={156.7} scale={1.38} kind="round" depth="near" delay="-3.8s" duration="4.8s" reduceMotion={reduceMotion} />
            <Tree x={294} y={155.9} scale={0.84} kind="pine" depth="far" delay="-0.6s" duration="7s" reduceMotion={reduceMotion} />
            <defs>
              <linearGradient id="auth-road-gradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#2A3B52" />
                <stop offset=".48" stopColor="#243449" />
                <stop offset="1" stopColor="#1B2838" />
              </linearGradient>
            </defs>
            <path className="auth-road-base" d={AUTH_ROAD_PATH} />
            <path className="auth-road-rim" d={AUTH_ROAD_PATH} transform="translate(0 -10)" />
            <path className="auth-road-dashes" d={AUTH_ROAD_PATH} />
            {reduceMotion ? <g transform="translate(235 168) scale(.94)"><BusDrawing reduceMotion /></g> : <g className="auth-bus-motion">
              <animateMotion dur="10s" repeatCount="indefinite" rotate="auto" path={AUTH_ROAD_PATH} keyPoints=".1;.9" keyTimes="0;1" calcMode="linear" />
              <g transform="scale(.94)"><BusDrawing /></g>
            </g>}
        </svg></div></div>
        <div className="auth-story-footer"><span><ShieldCheck size={15} /> Every seat accounted for</span><span>Made for the miles ahead.</span></div>
      </section>
      <section className="auth-panel pb-6"><div className="auth-form-wrap">
        <span className="eyebrow">{isRecoveryView ? "ACCOUNT RECOVERY" : "GOOD TO HAVE YOU HERE"}</span><h2>{title}</h2><p className="auth-subtitle">{subtitle}</p>
        {!isRecoveryView && <div className="auth-tabs"><button type="button" className={mode === "login" ? "active" : ""} onClick={() => switchMode("login")}>Log in</button><button type="button" className={mode === "register" ? "active" : ""} onClick={() => switchMode("register")}>Sign up</button></div>}
        {view === "login" ? (
          <form className="auth-form" onSubmit={submit}>
            {mode === "register" && <label htmlFor="signup-name">Your name<input id="signup-name" autoComplete="name" required value={form.name} onChange={(event) => updateForm("name", event.target.value)} placeholder="e.g. Aanya Rao" /></label>}
            {mode === "register" && <fieldset className="signup-role-picker">
              <legend>What brings you to CHALO!?</legend>
              <button type="button" className={`signup-role-card ${form.role === "customer" ? "selected" : ""}`} aria-pressed={form.role === "customer"} onClick={() => updateForm("role", "customer")}>
                <strong>Passenger <span>(Customer)</span></strong><small>I want to find and book a bus ride</small>
              </button>
              <button type="button" className={`signup-role-card ${form.role === "operator" ? "selected" : ""}`} aria-pressed={form.role === "operator"} onClick={() => updateForm("role", "operator")}>
                <strong>Bus Operator <span>(Organiser)</span></strong><small>I run buses and want to list my routes</small>
              </button>
            </fieldset>}
            {mode === "register" && form.role === "operator" && <label htmlFor="signup-company">Travels / Operator Name <span className="auth-optional">(optional)</span><input id="signup-company" autoComplete="organization" value={form.company_name} onChange={(event) => updateForm("company_name", event.target.value)} placeholder="e.g. Kaveri Travels" /></label>}
            <label htmlFor="auth-email">Email address<input id="auth-email" type="email" autoComplete="email" required value={form.email} onChange={(event) => updateForm("email", event.target.value)} placeholder="you@example.com" /></label>
            <div className="auth-password-field">
              <div className="auth-field-heading"><span>Password</span>{mode === "login" && <button type="button" className="text-button forgot-password" onClick={() => setView("forgot-email")}>Forgot password?</button>}</div>
              <PasswordField id="auth-password" label="Password" hideLabel autoComplete={mode === "login" ? "current-password" : "new-password"} value={form.password} onChange={(event) => updateForm("password", event.target.value)} placeholder="Enter your password" />
            </div>
            {mode === "register" && <>
              <PasswordField id="signup-confirm-password" label="Confirm password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Re-enter your password" />
              {registrationMismatch && <p className="auth-inline-error" role="alert">Passwords do not match</p>}
            </>}
            <button disabled={busy || registrationMismatch} aria-busy={busy} type="submit" className="button button-primary full-button">
              <span>{busy ? mode === "login" ? "Signing you in..." : "Creating account..." : mode === "login" ? "Log in to CHALO!" : "Create Account"}</span>
              {busy ? <LoaderCircle className="auth-submit-spinner" size={17} aria-hidden="true" /> : <ArrowRight className="auth-submit-arrow" size={17} aria-hidden="true" />}
            </button>
          </form>
        ) : view === "forgot-email" ? (
          <form className="auth-form" onSubmit={requestReset}>
            <label htmlFor="recovery-email">Registered email address<input id="recovery-email" type="email" autoComplete="email" required value={form.email} onChange={(event) => updateForm("email", event.target.value)} placeholder="you@example.com" /></label>
            <button disabled={busy} type="submit" className="button button-primary full-button">{busy ? "One moment..." : "Send Verification Code"}<ArrowRight size={17} /></button>
            <button type="button" className="auth-back-link" onClick={backToLogin}><ArrowLeft size={14} /> Back to Log in</button>
          </form>
        ) : (
          <form className="auth-form" noValidate onSubmit={resetPassword}>
            <label htmlFor="recovery-email-confirm">Registered email address<input id="recovery-email-confirm" type="email" autoComplete="email" required readOnly value={form.email} /></label>
            <label htmlFor="recovery-otp">6-digit verification code<input id="recovery-otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" required value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Enter your code" /></label>
            {otpError && <p className="auth-inline-error" role="alert">{otpError}</p>}
            <PasswordField id="recovery-new-password" label="New password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="At least 8 characters" />
            <PasswordField id="recovery-confirm-password" label="Confirm new password" autoComplete="new-password" minLength={8} value={confirmNewPassword} onChange={(event) => setConfirmNewPassword(event.target.value)} placeholder="Re-enter your new password" />
            {resetPasswordError && <p className="auth-inline-error" role="alert">{resetPasswordError}</p>}
            <button disabled={busy} type="submit" className="button button-primary full-button">{busy ? "One moment..." : "Verify & Reset Password"}<ArrowRight size={17} /></button>
            <button type="button" className="auth-back-link" onClick={backToLogin}><ArrowLeft size={14} /> Back to Log in</button>
          </form>
        )}
      </div><p className="auth-legal">By continuing, you agree to travel responsibly. <span>CHALO! © {new Date().getFullYear()}</span></p></section>
    </main>
  );
}
