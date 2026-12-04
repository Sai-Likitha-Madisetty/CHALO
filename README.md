# CHALO!

<div align="center">

### High-Concurrency Bus Seat Reservation, Ticketing & Fleet Operations Platform

**Engineered against race conditions — featuring atomic seat holds, idempotent checkouts, a 24/7 AI travel concierge, 3D-inspired motion UI, and IST-enforced dynamic promotions.**

[![Live Demo](https://img.shields.io/badge/LIVE%20DEMO-VISIT%20APPLICATION-10b981?style=for-the-badge)](https://chalo-likitha24.vercel.app)
[![GitHub Repository](https://img.shields.io/badge/GITHUB-REPOSITORY-1f2937?style=for-the-badge&logo=github)](https://github.com/Sai-Likitha-Madisetty/CHALO)

![Backend](https://img.shields.io/badge/Backend-FastAPI%20%2B%20Python-009688?style=flat-square&logo=fastapi&logoColor=white)
![Frontend](https://img.shields.io/badge/Frontend-React%20%2B%20Vite-61DAFB?style=flat-square&logo=react&logoColor=black)
![Database](https://img.shields.io/badge/Database-PostgreSQL%20%2F%20SQLAlchemy-336791?style=flat-square&logo=postgresql&logoColor=white)
![Frontend Host](https://img.shields.io/badge/Frontend-Vercel-000000?style=flat-square&logo=vercel)
![Backend Host](https://img.shields.io/badge/Backend-Render-46E3B7?style=flat-square&logo=render&logoColor=black)
![Verification](https://img.shields.io/badge/Gate%20Tests-27%2F27%20Passed-22c55e?style=flat-square)

</div>

---

## Overview

**CHALO!** is a full-stack intercity bus booking and operator fleet management platform designed around real-world distributed systems constraints rather than simple form-to-database CRUD.

In live ticketing environments, flash demand causes simultaneous seat grabs, network drops trigger duplicate payment/confirm retries, abandoned checkouts lock inventory indefinitely, and client-side discount logic gets bypassed.

**CHALO!** solves each of these at the architectural layer while pairing the backend with an animated, tactile user experience, an AI-assisted 24/7 support concierge, and role-separated operator controls.

---

## What Sets CHALO! Apart From a Standard Web App

| Capability | Standard Booking CRUD | CHALO! Engineering Implementation |
| :--- | :--- | :--- |
| **Seat Contention (`G1`)** | Naive `SELECT` + `UPDATE` causes double-bookings under concurrent traffic | Atomic concurrency locking guarantees **zero oversells** (`1` created, `N-1` rejected with `409 Conflict`) |
| **Abandoned Checkouts (`G2`)** | Held seats stay blocked until manual cleanup or cron lag | Strict **2-minute TTL** hold lifecycle with lazy expiration release and `410 Gone` rejection on expired confirms |
| **Network Retries (`G3`)** | Duplicate clicks or timeouts create duplicate tickets | End-to-end **`Idempotency-Key`** enforcement guarantees **1 booking** across repeated concurrent/sequential retries |
| **Access Control (`G4`)** | Basic login check without resource ownership verification | Strict user-scoped hold/booking ownership (`403 Forbidden` on cross-user confirm/cancel) + operator RBAC |
| **24/7 Travel Concierge** | Static FAQ page or external dead link | Built-in **CHALO! Help** assistant powered by Gemini with automatic deterministic fallback when offline/unkeyed |
| **Motion & Visual Craft** | Plain static tables and abrupt page transitions | 3D-inspired animated bus welcome transition, interactive lower/upper sleeper deck map, and express boarding passes |
| **Promo & Pricing Integrity** | Frontend-only coupon math easily tampered with | Server-validated promo engine (`WEEKEND20` checked against **Asia/Kolkata IST** departure dates, `FIRSTCHALO`, Student Pass) |
| **Account Security** | Plain reset link without rate/attempt limits | Enumeration-safe forgot-password flow with timed OTP codes, single-use invalidation, and 5-attempt lockout |

---

## Core Engineering & Product Features

### 1. Concurrency-Safe Booking State Machine (`G1` – `G5`)

- **Atomic Seat Holds (`G1`):** Isolates competing seat hold requests so simultaneous users never claim the same berth.
- **2-Minute Hold TTL & Lazy Expiry (`G2`):** Holds automatically expire after 120 seconds, returning unclaimed seats to live inventory and rejecting late confirmations (`410 Gone`).
- **Idempotent Confirmation (`G3`):** Every checkout submission carries a unique `Idempotency-Key`, ensuring retries return the original confirmed ticket instead of issuing duplicates.
- **Ownership & Role Guardrails (`G4`):** Prevents cross-account hold hijacking (`403`) and isolates customer routes from operator fleet management endpoints.
- **Inventory & Audit Reconciliation (`G5`):** Reconciles holds, confirmations, expirations, and cancellations so seat counts and booking logs remain mathematically consistent.

### 2. Built-In 24/7 Travel & Operator Concierge (`CHALO! Help`)

- Context-aware floating assistant accessible across customer and operator flows.
- Answers booking, hold-timer, cancellation, promo eligibility, and fleet operations queries using **Google Gemini**.
- Backed by a resilient **deterministic FAQ fallback engine** so users always receive accurate responses even without an active LLM key or during upstream API timeouts.

### 3. Animated, Tactile Booking & Boarding Pass Experience

- **3D-Inspired Welcome Transition:** Smooth animated bus transition overlay upon authentication.
- **Interactive Sleeper Deck Selector:** Visual Lower & Upper Deck seat layout with live availability conflict alerts, multi-passenger details capture, and step-by-step checkout progress (`Seats → Passengers → Review`).
- **Express Boarding Pass:** Digital ticket cards with one-click copyable booking references (`#CHL-...`), formatted passenger mobile contact display, departure schedules, and post-ride feedback submission.

### 4. IST-Enforced Dynamic Promotions & Fare Engine

- **`WEEKEND20`:** Automatically evaluates bus departure dates in **India Standard Time (`Asia/Kolkata`)**—applying only to Saturday and Sunday departures on both the live UI preview and backend confirmation validator.
- **`FIRSTCHALO`:** Validates first-time booking eligibility against confirmed booking history.
- **`STUDENT` Pass:** Recognizes verified academic email domains and persists discounted fares atomically at confirmation.

### 5. Dual-Role Customer & Operator Workflows

- **Customers:** Route discovery, past-departure filtering, timed seat holds, promo application, express boarding passes, pre-departure cancellations, and post-ride ratings/reviews.
- **Operators:** Dedicated fleet dashboard to publish routes, inspect live seat manifests, view aggregated passenger feedback summaries, and cancel trips with automatic booking cancellation and hold release.

---

## Tech Stack

### Frontend

| Technology | Purpose |
| :--- | :--- |
| **React** | Component-driven UI for route search, interactive sleeper deck maps, checkout modal, and boarding passes |
| **Vite** | High-speed bundler and production build pipeline (`VITE_API_URL`) |
| **Custom CSS & Motion UI** | 3D-inspired bus transition animations, responsive mobile/desktop header & drawer layouts, and polish styling |

### Backend & Verification

| Technology | Purpose |
| :--- | :--- |
| **Python & FastAPI** | Async REST API, booking state machine, RBAC middleware, IST promo validation, and OpenAPI docs |
| **SQLAlchemy & PostgreSQL / SQLite** | Relational persistence for users, buses, holds, idempotency records, bookings, OTPs, and post-ride reviews |
| **Gemini API + Fallback Engine** | Role-aware 24/7 support assistant with deterministic fallback coverage |
| **pytest & asyncio** | Automated verification suite (**27/27 passing tests**) + live concurrency/idempotency stress runner |

### Infrastructure & Deployment

| Technology | Purpose |
| :--- | :--- |
| **Vercel** | Production SPA hosting with rewrite rules |
| **Render** | Hosted FastAPI backend service |
| **Git & GitHub** | Version control, automated deploy triggers, and source hosting |

---

## System Architecture

```text
+------------------------------------------------------------------------------+
|                         Client (Desktop & Mobile Web)                        |
|      React + Vite SPA • Animated Bus Overlay • Deck Seat Map • AI Concierge  |
+--------------------------------------+---------------------------------------+
                                       |
                                       | HTTPS (JSON • Bearer Auth • Idempotency-Key)
                                       v
+------------------------------------------------------------------------------+
|                         FastAPI Application (Render)                         |
|                                                                              |
|  +--------------------+  +----------------------+  +----------------------+  |
|  | Auth, RBAC & OTP   |  | Hold & TTL Engine    |  | Idempotent Confirm & |  |
|  | (403 / Lockout)    |  | (G1 Lock / G2 120s)  |  | IST Promo Validator  |  |
|  +--------------------+  +----------------------+  +----------------------+  |
|                                                                              |
|  +--------------------+  +----------------------+                            |
|  | Audit Reconciler   |  | CHALO! Help Concierge|                            |
|  | (G5 Consistency)   |  | (Gemini + Fallback)  |                            |
|  +--------------------+  +----------------------+                            |
+--------------------------------------+---------------------------------------+
                                       |
                                       v
+------------------------------------------------------------------------------+
|                     Relational Persistence & Audit Ledger                    |
|        Users • Buses • Seat Holds • Bookings • Idempotency Keys • Reviews    |
+------------------------------------------------------------------------------+
```

---

## Verification & Quality Gates (`27/27` Tests + Live Contention Check)

Every critical invariant is verified both in the automated test suite (`backend/tests/test_gates.py`) and against the live deployed backend (`live_gate_test.py`):

- **`G1` Concurrency Under Load:** 20 simultaneous hold requests for a single seat produce **1 `201 Created`** and **19 `409 Conflict`** responses—zero oversells.
- **`G2` Timed Hold Expiration:** Unconfirmed holds automatically release seats after 2 minutes; stale confirmations return `410 Gone`.
- **`G3` Idempotent Checkout:** 10 concurrent and sequential confirmation retries sharing an `Idempotency-Key` produce **1 booking**.
- **`G4` Ownership & Role Isolation:** Cross-user hold confirmations/cancellations and customer access to operator endpoints are blocked with `403 Forbidden`.
- **`G5` Audit Reconciliation & Promo Integrity:** Verified inventory reconciliation, Saturday/Sunday IST acceptance vs. Monday/Friday rejection for `WEEKEND20`, single-use `FIRSTCHALO`, OTP brute-force lockout, and assistant fallback resilience.

---

## Local Development Setup

### 1. Clone & Start Backend

```bash
git clone https://github.com/Sai-Likitha-Madisetty/CHALO.git

cd CHALO/backend

python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\Activate.ps1

# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt

uvicorn main:app --reload
```

### 2. Start Frontend

Open another terminal:

```bash
cd CHALO/frontend

npm install

# Configure VITE_API_URL=http://127.0.0.1:8000 in .env
# when running against the local backend.

npm run dev
```

### 3. Run the Gate & Integration Test Suite

From the backend directory:

```bash
pytest -v
```

---

## Deployment

| Component | Platform | URL |
| :--- | :--- | :--- |
| **Frontend** | Vercel | [chalo-likitha24.vercel.app](https://chalo-likitha24.vercel.app) |
| **Backend** | Render | [chalo-backend-cdyk.onrender.com](https://chalo-backend-cdyk.onrender.com) |
| **Source Code** | GitHub | [Sai-Likitha-Madisetty/CHALO](https://github.com/Sai-Likitha-Madisetty/CHALO) |

---

<div align="center">

**Engineered for zero oversells. Designed for effortless travel.**

If **CHALO!** impressed you with its concurrency guarantees, animated booking experience, or AI concierge fallback architecture, consider giving this repository a **Star**.

*Hold cleanly. Confirm once. Travel smarter.*

</div>
