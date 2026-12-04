<h1 align="center">CHALO!</h1>

<h3 align="center">
  High-Concurrency Bus Seat Reservation, Ticketing & Fleet Operations Platform
</h3>

<p align="center">
  <strong>
    Engineered against race conditions — featuring atomic seat holds,
    idempotent checkouts, a 24/7 AI travel concierge, 3D-inspired motion UI,
    and IST-enforced dynamic promotions.
  </strong>
</p>

<p align="center">
  <a href="https://chalo-likitha24.vercel.app">
    <img src="https://img.shields.io/badge/LIVE%20DEMO-VISIT%20APPLICATION-10b981?style=for-the-badge" />
  </a>
  <a href="https://github.com/Sai-Likitha-Madisetty/CHALO">
    <img src="https://img.shields.io/badge/GITHUB-REPOSITORY-1f2937?style=for-the-badge&logo=github" />
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Backend-FastAPI%20%2B%20Python-009688?style=flat-square&logo=fastapi&logoColor=white" />
  <img src="https://img.shields.io/badge/Frontend-React%20%2B%20Vite-61DAFB?style=flat-square&logo=react&logoColor=black" />
  <img src="https://img.shields.io/badge/Database-PostgreSQL%20%2F%20SQLAlchemy-336791?style=flat-square&logo=postgresql&logoColor=white" />
  <img src="https://img.shields.io/badge/Frontend-Vercel-000000?style=flat-square&logo=vercel" />
  <img src="https://img.shields.io/badge/Backend-Render-46E3B7?style=flat-square&logo=render&logoColor=black" />
  <img src="https://img.shields.io/badge/Gate%20Tests-27%2F27%20Passed-22c55e?style=flat-square" />
</p>

---


## Overview

**CHALO!** is a full-stack intercity bus booking and operator fleet management platform engineered around real-world distributed systems constraints rather than basic form-to-database CRUD.

In live ticketing environments, flash demand triggers simultaneous seat grabs, unstable mobile networks cause duplicate payment/confirmation retries, abandoned checkouts lock inventory indefinitely, and client-side coupon checks are trivial to bypass. **CHALO!** enforces strict concurrency, TTL expiration, idempotency, ownership, and pricing invariants directly on the server while pairing the backend with an animated, tactile user experience, an AI-assisted 24/7 support concierge, and role-separated operator controls.

---

## Why CHALO! Stands Apart From a Standard Web App

| Capability | Standard Booking CRUD | CHALO! Engineering Implementation |
| :--- | :--- | :--- |
| **Seat Contention (`G1`)** | Naive `SELECT` + `UPDATE` causes double-bookings under concurrent traffic | Atomic concurrency locking guarantees **zero oversells** (`1` created, `N-1` rejected with `409 Conflict`) |
| **Abandoned Checkouts (`G2`)** | Held seats remain blocked until manual cleanup or delayed cron sweeps | Strict **2-minute TTL** hold lifecycle with lazy expiration release and `410 Gone` rejection on expired confirms |
| **Network Retries (`G3`)** | Duplicate clicks or timeouts generate duplicate tickets | End-to-end **`Idempotency-Key`** enforcement guarantees **1 booking** across repeated concurrent and sequential retries |
| **Access Control (`G4`)** | Basic login check without resource-level ownership verification | Strict user-scoped hold/booking ownership (`403 Forbidden` on cross-user confirm/cancel) + operator RBAC |
| **Inventory Integrity (`G5`)** | Seat counts drift out of sync across cancellations and expirations | Automated audit reconciliation across holds, confirmations, expirations, and cancellations |
| **24/7 Travel Concierge** | Static FAQ page or non-functional placeholder widget | Built-in **CHALO! Help** assistant powered by **Google Gemini** with automatic deterministic fallback when offline or unkeyed |
| **Motion & Visual Craft** | Plain static tables and abrupt screen transitions | 3D-inspired animated bus welcome transition, interactive Lower/Upper sleeper deck selector, and express digital boarding passes |
| **Promo & Pricing Integrity** | Frontend-only discount math vulnerable to tampering | Server-validated promo engine (`WEEKEND20` enforced against **Asia/Kolkata IST** departure dates, `FIRSTCHALO`, and Student Pass) |
| **Account & OTP Security** | Unthrottled reset links with user-enumeration leaks | Enumeration-safe password reset with timed OTP codes, single-use invalidation, and 5-attempt brute-force lockout |

---

## Core Engineering & Product Capabilities

### 1. Concurrency-Safe Booking State Machine (`G1` – `G5`)

- **Atomic Seat Holds (`G1`):** Serializes competing seat hold requests so simultaneous users never claim the same berth.
- **2-Minute Hold TTL & Lazy Expiry (`G2`):** Unconfirmed holds automatically expire after 120 seconds, releasing seats back into live inventory and rejecting late confirmations with `410 Gone`.
- **Idempotent Booking Confirmation (`G3`):** Every checkout submission sends a unique `Idempotency-Key`, ensuring retries return the original confirmed booking instead of issuing duplicates.
- **Ownership & Role Guardrails (`G4`):** Blocks cross-account hold hijacking (`403 Forbidden`) and isolates customer endpoints from operator fleet operations.
- **Audit Reconciliation (`G5`):** Reconciles holds, confirmations, expirations, and cancellations so live seat counts and booking ledgers stay mathematically consistent.

### 2. Built-In 24/7 Travel & Operator Concierge (`CHALO! Help`)

- Context-aware floating assistant embedded across both customer and operator views.
- Answers booking, hold-timer, cancellation, promo eligibility, and fleet operations questions using **Google Gemini**, backed by a resilient **deterministic FAQ fallback engine** so users always receive accurate guidance even without an active LLM key or during upstream API timeouts.

### 3. Animated, Tactile Booking & Express Boarding Pass Experience

- **3D-Inspired Welcome Transition:** Smooth animated bus overlay triggered upon login and registration.
- **Interactive Sleeper Deck Selector:** Visual Lower & Upper Deck berth map with live conflict toast alerts, multi-passenger details capture, and a 3-step checkout flow (`Seats -> Passengers -> Review`).
- **Express Digital Boarding Pass:** Boarding pass cards featuring one-click copyable booking references (`#CHL-...`), formatted passenger mobile contact numbers, departure schedules, pre-departure cancellation, and post-ride ratings/reviews.

### 4. IST-Enforced Dynamic Promotions & Fare Engine

- **`WEEKEND20`:** Evaluates bus departure dates in **India Standard Time (`Asia/Kolkata`)**—applying strictly to Saturday and Sunday departures on both the client fare preview and backend confirmation validator.
- **`FIRSTCHALO`:** Verifies first-time booking eligibility against confirmed booking history.
- **`STUDENT` Pass:** Validates eligible academic email domains and persists discounted fares atomically at confirmation.

### 5. Dual-Role Customer & Operator Workflows

- **Customer Portal:** Route discovery, automatic filtering of departed trips, timed seat holds, promo application, express boarding passes, pre-departure cancellations, and post-ride feedback.
- **Operator Fleet Dashboard:** Publish new routes, inspect live passenger/seat manifests, monitor aggregated post-ride feedback summaries, and cancel trips with cascading booking cancellation and hold release.

---

## Tech Stack

### Frontend

![React](https://skillicons.dev/icons?i=react)
![Vite](https://skillicons.dev/icons?i=vite)
![CSS](https://skillicons.dev/icons?i=css)

| Technology | Purpose |
| :--- | :--- |
| **React** | Component-driven UI for route discovery, interactive sleeper deck maps, checkout modal, and boarding passes |
| **Vite** | High-speed frontend bundler and production environment configuration (`VITE_API_URL`) |
| **Custom CSS & Motion UI** | 3D-inspired bus transition animations, responsive mobile/desktop header & drawer layouts, and visual polish |

### Backend & Verification

![Python](https://skillicons.dev/icons?i=python)
![FastAPI](https://skillicons.dev/icons?i=fastapi)

| Technology | Purpose |
| :--- | :--- |
| **Python & FastAPI** | Async REST API, booking state machine, RBAC middleware, IST promo validation, and OpenAPI schema |
| **SQLAlchemy & PostgreSQL / SQLite** | Relational persistence for users, buses, seat holds, idempotency records, bookings, OTPs, and post-ride reviews |
| **Google Gemini + Fallback Engine** | Role-aware 24/7 support concierge with deterministic fallback resilience |
| **pytest & asyncio** | Automated verification suite (**27/27 passing tests**) + live concurrency/idempotency stress runner |

### Infrastructure & Deployment

![Vercel](https://skillicons.dev/icons?i=vercel)
![Git](https://skillicons.dev/icons?i=git)
![GitHub](https://skillicons.dev/icons?i=github)

| Technology | Purpose |
| :--- | :--- |
| **Vercel** | Production SPA hosting with client-side routing rewrites (`https://chalo-likitha24.vercel.app`) |
| **Render** | Hosted FastAPI backend service (`https://chalo-backend-cdyk.onrender.com`) |
| **Git & GitHub** | Version control, automated deployment pipelines, and source hosting |

---

## System Architecture

CHALO! follows a client-server architecture where the React frontend communicates with the FastAPI backend through REST APIs. The backend manages authentication, booking operations, seat reservations, promotional validation, and AI assistance while maintaining booking records in relational storage.

```mermaid
flowchart TB
    A["Client Browser<br/>React + Vite SPA<br/>Desktop & Mobile Web<br/>Customer & Operator Interface"]

    A -->|"HTTPS<br/>REST API • JSON<br/>Bearer Auth • Idempotency-Key"| B["FastAPI Application<br/>Backend Server • Render"]

    subgraph SERVICES["Backend Services"]
        C["Authentication & Security<br/>JWT • RBAC • OTP"]
        D["Bus & Route Management<br/>Fleet Operations"]
        E["Seat Hold Engine<br/>G1 Atomic Locking<br/>G2 2-Minute TTL"]
        F["Booking & Confirmation<br/>G3 Idempotency"]
        G["Fare & Promo Validator<br/>IST • WEEKEND20<br/>FIRSTCHALO • STUDENT"]
        H["Audit Reconciler<br/>G5 Inventory Consistency"]
        I["CHALO! Help<br/>Gemini + FAQ Fallback"]
    end

    B --> C
    B --> D
    B --> E
    B --> F
    B --> G
    B --> H
    B --> I

    C --> DB[("Relational Database<br/>Users • OTP Records")]
    D --> DB
    E --> DB
    F --> DB
    G --> DB
    H --> DB

    DB --> DATA[("Bookings • Seat Holds<br/>Idempotency Records<br/>Buses • Reviews")]

    I <-->|"AI Support Requests"| J["Google Gemini API"]

    F --> K["Digital Boarding Pass<br/>Booking Reference"]
    D --> L["Operator Dashboard<br/>Passenger & Seat Manifests"]
```

---

## Verification & Quality Gates (`27/27` Tests + Live Contention Check)

Every critical invariant is verified both in the automated test suite (`backend/tests/test_gates.py`) and against the live deployed backend (`live_gate_test.py`):

- **`G1` Concurrency Under Load:** 20 simultaneous hold requests for a single seat produce **1 `201 Created`** and **19 `409 Conflict`** responses — zero oversells.
- **`G2` Timed Hold Expiration:** Unconfirmed holds automatically release seats after 2 minutes; late confirmations return `410 Gone`.
- **`G3` Idempotent Checkout:** 10 concurrent and sequential confirmation retries sharing an `Idempotency-Key` produce **1 booking**.
- **`G4` Ownership & Role Isolation:** Cross-user hold confirmations/cancellations and customer access to operator endpoints are rejected with `403 Forbidden`.
- **`G5` Audit Reconciliation & Promo Integrity:** Verified inventory reconciliation, Saturday/Sunday IST acceptance vs. Monday/Friday rejection for `WEEKEND20`, single-use `FIRSTCHALO`, OTP brute-force lockout, and assistant fallback resilience.

---

## Local Development Setup

### 1. Clone & Start Backend

```bash
git clone https://github.com/Sai-Likitha-Madisetty/CHALO.git
cd CHALO/backend

python -m venv .venv
```

**Windows PowerShell:**

```powershell
.\.venv\Scripts\Activate.ps1
```

**macOS / Linux:**

```bash
source .venv/bin/activate
```

Install dependencies and start the backend:

```bash
pip install -r requirements.txt
uvicorn main:app --reload
```

### 2. Start Frontend

Open another terminal:

```bash
cd CHALO/frontend
npm install
```

Set `VITE_API_URL=http://127.0.0.1:8000` in your frontend `.env` file.

Start the frontend:

```bash
npm run dev
```

### 3. Run the Gate & Integration Test Suite

From the backend directory:

```bash
pytest -v
```

---

## Live Application

| Component | Platform | Link |
| :--- | :--- | :--- |
| **Frontend** | Vercel | [Visit CHALO!](https://chalo-likitha24.vercel.app) |
| **Backend** | Render | [Backend Service](https://chalo-backend-cdyk.onrender.com) |
| **Source Code** | GitHub | [View Repository](https://github.com/Sai-Likitha-Madisetty/CHALO) |

---

## Project Highlights

- Built a full-stack intercity bus booking and fleet management platform.
- Implemented atomic seat reservation to prevent double bookings.
- Added automatic seat release using a 2-minute reservation timer.
- Implemented idempotent booking confirmation to prevent duplicate bookings.
- Developed an AI-powered travel assistant with a deterministic fallback system.
- Added server-side fare validation and IST-based promotional offers.
- Built separate customer and operator workflows.
- Created automated tests for concurrency, booking reliability, security, and business rules.

---

<h3 align="center">
  Built for reliable journeys. Powered by code.
</h3>

<p align="center">
  If CHALO! impressed you with its concurrency guarantees,
  booking experience, or AI travel assistant, consider giving
  this repository a star.
  <br/>
  Every star helps this project reach more developers.
</p>

<p align="center">
  <a href="https://github.com/Sai-Likitha-Madisetty/CHALO">
    <img src="https://img.shields.io/badge/★%20STAR%20THIS%20REPOSITORY-181717?style=for-the-badge&logo=github&logoColor=white" />
  </a>
</p>

<p align="center">
  <sub>Smarter bookings. Reliable reservations. Better journeys.</sub>
</p>
