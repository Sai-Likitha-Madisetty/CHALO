import { useCallback, useEffect, useRef, useState } from "react";
import "./WelcomeJourneyOverlay.css";

function Passenger({ x, skin, hair, shirt, headphones = false, backpack = false, wave = false }) {
  return (
    <g className="welcome-passenger" transform={`translate(${x} 0)`}>
      {backpack && <path d="M-18 211q-8 1-8 9v14h12v-19" fill="#D97732" />}
      <path d="M-18 236q1-18 18-19t19 19Z" fill={shirt} />
      {wave && <path className="welcome-wave" d="M13 222q8-11 13-22" fill="none" stroke={skin} strokeWidth="5" strokeLinecap="round" />}
      <circle cx="0" cy="199" r="12" fill={skin} />
      <path d="M-12 198q-1-14 12-15 12 1 12 14-5-7-10-8-5 7-14 9Z" fill={hair} />
      <path d="M-5 202q5 5 10 0" fill="none" stroke="#7D3F39" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="-4" cy="198" r="1" fill="#25324A" />
      <circle cx="5" cy="198" r="1" fill="#25324A" />
      {headphones && (
        <g fill="none" stroke="#FFB45F" strokeWidth="2.5">
          <path d="M-12 200v-4a12 12 0 0 1 24 0v4" />
          <rect x="-14" y="197" width="4" height="8" rx="2" fill="#FFB45F" stroke="none" />
          <rect x="10" y="197" width="4" height="8" rx="2" fill="#FFB45F" stroke="none" />
        </g>
      )}
    </g>
  );
}

function LandscapeScene() {
  return (
    <svg
      className="welcome-scene__landscape"
      viewBox="0 0 960 600"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="welcome-hill-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#283A61" />
          <stop offset="1" stopColor="#172849" />
        </linearGradient>
        <linearGradient id="welcome-hill-near" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1B3855" />
          <stop offset="1" stopColor="#12253F" />
        </linearGradient>
        <linearGradient id="welcome-road" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#26344A" />
          <stop offset="1" stopColor="#111A2D" />
        </linearGradient>
      </defs>
      <g className="welcome-parallax welcome-parallax--far">
        <path d="M0 357q78-99 164-37 78 57 155 2 82-58 159 0 84 64 165 0 80-63 157 12 67 65 160 20v116H0Z" fill="url(#welcome-hill-far)" />
      </g>
      <path d="M0 405q105-61 212-5 72 39 150-3 85-47 169 6 79 50 157-2 86-57 167 2 49 30 105-5v84H0Z" fill="url(#welcome-hill-near)" />
      <g className="welcome-tree welcome-tree--one" transform="translate(66 429)">
        <path d="M0 0v-62" stroke="#182941" strokeWidth="8" strokeLinecap="round" />
        <path d="M0-108 32-61H17L43-28H18v18h-36v-18h-25l26-33h-15Z" fill="#284D62" />
        <path d="M0-99 4-68" stroke="#64829A" strokeWidth="3" opacity=".35" />
      </g>
      <g className="welcome-tree welcome-tree--two" transform="translate(896 425)">
        <path d="M0 0v-56" stroke="#172840" strokeWidth="7" strokeLinecap="round" />
        <path d="M0-99 30-56H14L39-27H15v16h-30v-16h-24l25-29h-15Z" fill="#23475C" />
      </g>
      <g className="welcome-breeze">
        <path d="M68 305h95m-73 17h54m600-49h112m-69 18h62" />
      </g>
      <path d="M0 430q230-58 480-54t480 54v170H0Z" fill="url(#welcome-road)" />
      <path d="M0 430q230-58 480-54t480 54" fill="none" stroke="#54637B" strokeWidth="2" opacity=".5" />
      <g className="welcome-road-lights">
        <path d="M36 495h86l-18 5H42Z" />
        <path d="M204 482h66l-10 4h-63Z" />
        <path d="M691 480h67l10 4h-72Z" />
        <path d="M836 494h88l13 5h-93Z" />
        <path d="M330 548h54l-7 4h-52Z" />
        <path d="M566 546h55l8 4h-58Z" />
      </g>
      <g className="welcome-lane-glow">
        <path d="M71 575h116m586 0h116" />
      </g>
    </svg>
  );
}

function CoachScene() {
  return (
    <svg
      className="welcome-scene__coach"
      viewBox="0 0 960 470"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="welcome-coach-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FF9A48" />
          <stop offset=".18" stopColor="#F96725" />
          <stop offset=".58" stopColor="#D9471E" />
          <stop offset="1" stopColor="#9E2E25" />
        </linearGradient>
        <linearGradient id="welcome-coach-front" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FF9A4F" />
          <stop offset=".48" stopColor="#F35C23" />
          <stop offset="1" stopColor="#A83425" />
        </linearGradient>
        <linearGradient id="welcome-window" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#253955" />
          <stop offset=".55" stopColor="#101D34" />
          <stop offset="1" stopColor="#0A1426" />
        </linearGradient>
        <radialGradient id="welcome-headlight">
          <stop offset="0" stopColor="#FFF9D1" stopOpacity="1" />
          <stop offset=".28" stopColor="#FFD476" stopOpacity=".8" />
          <stop offset="1" stopColor="#FF8A35" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="welcome-wheel">
          <stop offset="0" stopColor="#53647A" />
          <stop offset=".48" stopColor="#26344B" />
          <stop offset="1" stopColor="#0A1020" />
        </radialGradient>
        <filter id="welcome-shadow-blur" x="-30%" y="-100%" width="160%" height="300%">
          <feGaussianBlur stdDeviation="11" />
        </filter>
        <filter id="welcome-light-glow" x="-150%" y="-150%" width="400%" height="400%">
          <feGaussianBlur stdDeviation="8" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <clipPath id="welcome-windows">
          <path d="M278 184q5-13 22-13h276q29 0 47 21l26 36H272Z" />
        </clipPath>
      </defs>
      <g className="welcome-coach-travel">
        <ellipse cx="474" cy="350" rx="255" ry="25" fill="#030916" opacity=".74" filter="url(#welcome-shadow-blur)" />
        <g className="welcome-coach">
          <g transform="translate(345 317)">
            <g className="welcome-wheel-spin">
              <circle r="33" fill="#080D19" />
              <circle r="25" fill="url(#welcome-wheel)" stroke="#75839A" strokeWidth="2" />
              <circle r="8" fill="#F7A35C" />
              <path d="M0-20v40M-20 0h40M-14-14l28 28M14-14-14 14" stroke="#8C9BB0" strokeWidth="2" opacity=".65" />
            </g>
          </g>
          <g transform="translate(594 317)">
            <g className="welcome-wheel-spin">
              <circle r="34" fill="#080D19" />
              <circle r="25" fill="url(#welcome-wheel)" stroke="#75839A" strokeWidth="2" />
              <circle r="8" fill="#F7A35C" />
              <path d="M0-20v40M-20 0h40M-14-14l28 28M14-14-14 14" stroke="#8C9BB0" strokeWidth="2" opacity=".65" />
            </g>
          </g>

          <path d="M244 232q0-61 31-73 15-8 41-8h277q42 0 70 35l32 41q9 12 9 30v34q0 17-17 20H259q-18-3-18-20Z" fill="url(#welcome-coach-body)" stroke="#FFC17D" strokeWidth="2" />
          <path d="M249 232q1-61 31-73 15-8 41-8h277q42 0 70 35l32 41" fill="none" stroke="#FFE0A7" strokeWidth="4" strokeLinecap="round" opacity=".8" />
          <path d="M669 224q22 5 34 29 4 8 4 18v20q0 17-17 20h-21Z" fill="url(#welcome-coach-front)" stroke="#FFB567" strokeWidth="1.5" />
          <path d="M251 277h415v24H259q-8-2-8-12Z" fill="#A93427" opacity=".62" />
          <path d="M271 238h377" stroke="#FFD59B" strokeWidth="2" opacity=".55" />

          <g clipPath="url(#welcome-windows)">
            <path d="M260 164h390v80H260Z" fill="url(#welcome-window)" />
            <Passenger x={319} skin="#E7AA82" hair="#382B36" shirt="#5A83A0" wave />
            <Passenger x={389} skin="#B9765C" hair="#1B2538" shirt="#E0A14E" headphones />
            <Passenger x={459} skin="#F0BE96" hair="#5B3930" shirt="#567B6A" backpack />
            <Passenger x={529} skin="#D89370" hair="#252033" shirt="#8A6BA0" wave headphones />
            <path d="M277 177 344 171h11l-54 62h-11Z" fill="#D8E9FC" opacity=".08" />
            <path d="M578 174h8l-50 63h-7Z" fill="#D8E9FC" opacity=".08" />
          </g>
          <path d="M274 237h371" stroke="#FFD99E" strokeWidth="2" opacity=".62" />
          <path d="M275 184q5-13 25-13h272q31 0 51 21l26 36H272Z" fill="none" stroke="#FFD08C" strokeWidth="2" opacity=".8" />
          <path d="M284 258h95" stroke="#FFBE78" strokeWidth="2" opacity=".65" />
          <text x="458" y="278" textAnchor="middle" fill="#FFE6C0" fontSize="16" fontWeight="800" fontFamily="Arial, sans-serif" letterSpacing="3">CHALO!</text>
          <path d="M366 244v47m220-47v47" stroke="#8D2E28" strokeWidth="2" opacity=".7" />
          <path d="M682 267q10-8 18 0v10h-18Z" fill="#FFF2BC" filter="url(#welcome-light-glow)" />
          <circle cx="691" cy="273" r="24" fill="url(#welcome-headlight)" />
          <path d="M261 293h415" stroke="#FF9B5B" strokeWidth="3" opacity=".65" />
        </g>
      </g>
    </svg>
  );
}

export default function WelcomeJourneyOverlay({ userName, onComplete }) {
  const [isLeaving, setIsLeaving] = useState(false);
  const [prefersReducedMotion] = useState(
    () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false,
  );
  const autoTimer = useRef(null);
  const exitTimer = useRef(null);
  const isLeavingRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  const firstName = userName?.trim().split(/\s+/)[0] || "traveler";

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const beginExit = useCallback((skip = false) => {
    if (isLeavingRef.current) return;
    isLeavingRef.current = true;
    setIsLeaving(true);
    window.clearTimeout(autoTimer.current);
    exitTimer.current = window.setTimeout(
      () => onCompleteRef.current(),
      prefersReducedMotion ? 140 : skip ? 180 : 360,
    );
  }, [prefersReducedMotion]);

  useEffect(() => {
    autoTimer.current = window.setTimeout(
      beginExit,
      prefersReducedMotion ? 180 : 4640,
    );
    return () => {
      window.clearTimeout(autoTimer.current);
      window.clearTimeout(exitTimer.current);
    };
  }, [beginExit, prefersReducedMotion]);

  return (
    <div
      className={`welcome-journey ${isLeaving ? "is-leaving" : ""} ${prefersReducedMotion ? "reduce-motion" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-journey-title"
      aria-describedby="welcome-journey-subtitle"
    >
      <div className="welcome-journey__scene">
        <LandscapeScene />
        <CoachScene />
      </div>
      <div className="welcome-journey__shell">
        <header className="welcome-journey__header">
          <div className="welcome-journey__wordmark">CHALO<span>!</span><small>THE OPEN ROAD, YOUR WAY</small></div>
          <button type="button" className="welcome-journey__skip" onClick={() => beginExit(true)}>Skip <span aria-hidden="true">→</span></button>
        </header>

        <div className="welcome-journey__main">
          <section className="welcome-journey__copy" aria-live="polite">
            <p className="welcome-journey__eyebrow">YOUR JOURNEY STARTS HERE</p>
            <h1 id="welcome-journey-title">All aboard, <span>{firstName}</span>!</h1>
            <p className="welcome-journey__subtitle" id="welcome-journey-subtitle">Preparing your next destination...</p>
          </section>
          <div className="welcome-journey__progress" role="status" aria-label="Preparing your next destination">
            <div className="welcome-journey__progress-track"><span /></div>
            <p>Warming up the engine...</p>
          </div>
        </div>
      </div>
    </div>
  );
}
