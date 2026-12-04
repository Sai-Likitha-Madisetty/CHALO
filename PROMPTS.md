# PROMPTS.md — AI Development Log, Engineering Decisions & Corrections

- **Project:** CHALO! — Intercity Bus Ticket Booking & Seat Inventory System
- **Challenge:** Snovasys Fresher Hiring Challenge 2026 — Round 2
- **Developer:** Sai Likitha Madisetty
- **AI Tools Used:** GitHub Copilot and Google Gemini
- **Stack:** Python, FastAPI, SQLite (configurable via `DATABASE_URL` for PostgreSQL), React + Vite, deployed on Render & Vercel

---

## 1. How AI Was Used in This Project

AI tools were used throughout the development of **CHALO!** as development assistants for code generation, system design discussions, debugging, refactoring, and test-case preparation:

- Generating FastAPI endpoints, database models, request schemas, and backend business logic.
- Building React + Vite components, interactive seat/deck views, dashboards, and user-facing booking workflows.
- Designing authentication, role-based access, and operator/fleet functionality.
- Implementing temporary seat holds, booking confirmation, cancellation, and inventory management.
- Reviewing concurrency-related logic and identifying potential race conditions.
- Generating and improving `pytest` test cases and live concurrency verification checks.
- Debugging runtime errors, API integration issues, promo date rules, and frontend/mobile UI behaviour.

AI-generated code was treated as a starting point rather than an automatically correct solution. Every generated implementation was reviewed, modified, and tested end-to-end during development.

---

## 2. AI Mistakes, Rejected Approaches & Engineering Corrections

### Issue 1: Discount & Promo Eligibility Bypass (`FIRSTCHALO`, Student Pass & `WEEKEND20`)
- **What the AI got wrong:**
  1. The initial promotional offer implementation allowed logged-in users to apply `FIRSTCHALO` without checking their previous confirmed booking history.
  2. The initial student verification implementation relied on a `student_verified` flag in browser `localStorage`, allowing verification state to persist even when users entered unrelated email addresses.
  3. Initial weekend discount logic was not strictly gated on Saturday/Sunday trip departure dates in India Standard Time (`Asia/Kolkata`) across both client preview and server validation.
- **Why this was a problem:**
  Frontend-controlled verification and client-only discount math are not reliable security or pricing mechanisms; users could manipulate browser state or apply discounts to ineligible trips.
- **What I changed:**
  - Moved first-booking eligibility validation to the backend with account booking-history checks before applying `FIRSTCHALO`.
  - Restricted automatic academic email verification to supported academic domains (`.edu`, `.ac.in`, `.edu.in`, and `.res.in`), rejecting generic email providers, and bound verification state to the user account rather than a browser-only flag.
  - Enforced `WEEKEND20` eligibility against bus departure dates in `Asia/Kolkata` (IST) on the backend and aligned frontend fare previews with that rule.
- **Engineering lesson:** Eligibility, pricing, and verification rules that affect business operations must be enforced on the server.

### Issue 2: Past-Departure Buses Remaining Bookable & Cancellable
- **Affected features:** Passenger bus search, seat selection, and My Bookings.
- **What the AI got wrong:**
  1. Generated sample data used hardcoded departure dates.
  2. Passenger search did not consistently exclude buses whose departure times had already passed.
  3. Confirmed bookings for completed journeys continued to display an active cancellation action.
- **Why this was a problem:**
  Users could attempt to reserve seats on buses that had already departed, and the interface presented cancellation actions that were no longer valid.
- **What I changed:**
  - Added backend filtering to exclude expired departure times and cancelled buses from active passenger booking flows, rejecting hold or booking requests for departed buses.
  - Updated sample departure generation to use a rolling ~30-day upcoming window, added visible departure dates on bus cards, and added an optional date filter to the search interface.
  - Updated completed journeys to display a `COMPLETED` status, disabled cancellation actions in the UI for past trips, and added backend validation to reject cancellation of past-departure bookings.
- **Engineering lesson:** Time-sensitive business rules must be enforced by the backend, not just reflected in the frontend.

### Issue 3: Operator Trip Cancellation Leaving Passenger Tickets Active
- **Affected features:** Operator Studio and passenger My Bookings.
- **What the AI got wrong:**
  The initial operator cancellation implementation changed the bus status to `cancelled` without consistently updating existing passenger bookings or releasing their associated seat inventory.
- **Why this was a problem:**
  Passengers continued seeing active tickets for a cancelled trip, causing booking records and seat inventory to become inconsistent.
- **What I changed:**
  - Updated the operator cancellation workflow to cascade cancellations across affected passenger bookings within a single database transaction.
  - Restored seat inventory consistently and updated passenger My Bookings to display the operator-cancellation status clearly.
- **Engineering lesson:** Related booking and inventory changes must be handled atomically within the same database transaction.

### Issue 4: Runtime Prop Error in Post-Ride Feedback & Ticket/Header UI Details
- **Affected features:** Post-Ride Feedback, ticket boarding pass details, and navigation header.
- **What the AI got wrong:**
  1. The generated feedback modal expected an `onSubmitFeedback` callback prop, but the parent component did not pass it, causing a runtime error (`onSubmitFeedback is not a function`) on submission.
  2. Ticket contact details and top-bar profile display initially fell back to email instead of prioritizing formatted mobile contact numbers on tickets and the user's display name in the header.
- **Why this was a problem:**
  Missing callback props broke feedback submission at runtime, and displaying raw/fallback email strings instead of mobile contact and user name reduced clarity on tickets and mobile headers.
- **What I changed:**
  - Connected `onSubmitFeedback` end-to-end through the React component hierarchy to `POST /bookings/{booking_id}/feedback`, handled empty optional comments cleanly as `null`, added backend ownership validation to block feedback on another user's booking, and surfaced aggregated ratings on operator bus cards.
  - Updated ticket cards to display formatted mobile contact numbers when available and updated the header to display the signed-in user's name and matching initial cleanly on desktop and mobile.
- **Engineering lesson:** Component interfaces, callback dependencies, and user-facing data fields must be verified end-to-end across full user flows, not only in isolated components.

### Issue 5: Rule-Based Support Assistant Failing on Common Typos
- **Affected feature:** `POST /assistant/ask` (`CHALO! Help`).
- **What the AI got wrong:**
  The initial FAQ matching implementation relied on exact keyword matching, so a query with a minor typo (`"How to get verified as a stduent?"`) returned a generic fallback response instead of student verification instructions.
- **What I changed:**
  - Added query normalization, typo-tolerant stem matching, and synonym handling for student verification and booking queries.
  - Kept a zero-key deterministic fallback always available while supporting optional Gemini integration when `GEMINI_API_KEY` is configured, backed by `pytest` coverage.
- **Engineering lesson:** User-facing support and search features must account for natural spelling and phrasing variations.

### Issue 6: Rejected AI-Suggested Simulated GPS Tracking
- **Affected feature:** Bus Tracking.
- **What the AI got wrong:**
  AI generated a simulated live bus tracking modal displaying sample vehicle speeds (`62 km/h`) and artificial route progress on completed trips.
- **Why I rejected this approach:**
  Without physical bus GPS hardware or a live telemetry feed, presenting simulated speeds and locations as live tracking would mislead users.
- **What I changed:**
  - Rejected and completely removed the simulated GPS tracking feature, keeping the application focused strictly on verifiable seat-inventory and booking operations.
- **Engineering lesson:** Features backed only by simulated data should not be presented as real operational telemetry; engineering honesty outweighs cosmetic UI additions.

---

## 3. Core Booking-System Engineering & Hard Gates (G1–G5)

### G1 — No Overselling Under Concurrent Requests
- Enforced at the database layer using transactions, conditional/locked inventory updates, and unique constraints on active seat allocations so simultaneous requests for the same seat never exceed capacity.

### G2 — Automatic Expiration of Temporary Holds
- Temporary holds store backend expiration timestamps (`2-minute` TTL). Expired holds are excluded from active inventory calculations and automatically release their seats back to available inventory upon expiration.

### G3 — Idempotent Booking Confirmation
- Confirmation requests require an idempotency key persisted alongside the resulting booking with uniqueness enforcement, returning the exact original booking on retried or simultaneous duplicate requests.

### G4 — Server-Side Ownership and Authorization
- Every hold confirmation, ticket cancellation, feedback submission, and operator route modification validates authenticated user/operator ownership on the backend (`403 Forbidden` on unauthorized access), independent of UI visibility.

### G5 — Booking & Inventory Reconciliation
- Live seat availability is computed consistently on the server (`Total Capacity - Active Unexpired Holds - Confirmed Bookings`), keeping seat counts synchronized across holds, expirations, confirmations, and passenger or operator cancellations.

---

## 4. Database & Concurrency Notes

- The default configuration uses SQLite for portability and straightforward local evaluation, while supporting `DATABASE_URL` for PostgreSQL in cloud deployments.
- SQLite relies on database-level write locking, whereas PostgreSQL supports row-level locking (`SELECT ... FOR UPDATE`) for higher concurrent write throughput. All inventory guarantees are enforced via database transactions and constraints rather than application-level `if` checks alone.

---

## 5. Verification Coverage

| Category | What Is Verified |
| :--- | :--- |
| **Authentication & Roles** | Registration, login, OTP password reset security/lockout, and passenger vs. operator role boundaries |
| **Event / Bus Management** | Operator route creation with fixed seat capacity and operator ownership checks |
| **Availability & Filtering** | Live seat availability, past-departure exclusion, and route/date/type filtering |
| **Temporary Holds & TTL (`G2`)** | Seat reservation, 2-minute TTL expiration, and automatic seat restoration |
| **Idempotent Confirmation (`G3`)** | Single booking creation across retried requests with the same idempotency key |
| **Concurrency (`G1`)** | Simultaneous hold/booking requests against limited seats with zero overselling |
| **Ownership (`G4`)** | Rejection of cross-user hold confirmations, ticket cancellations, and operator edits |
| **Promos & Cancellations** | IST `WEEKEND20` day checks, `FIRSTCHALO` / student rules, passenger cancellation, operator trip cancellation cascade, and accurate seat counts |

---

## 6. Final Development Reflection

AI significantly accelerated scaffolding and test generation for **CHALO!**, but testing uncovered real flaws—including client-side promo verification loopholes, stale AI significantly accelerated scaffolding and test generation for **CHALO!**, but testing uncovered real flaws—including client-side promo verification loopholes, stale past-date bookings, un-cascaded operator cancellations, missing React callback props, and misleading simulated GPS telemetry. Catching, rejecting, and re-engineering those parts ensured the final system prioritizes reliable seat allocation, strict server-side authorization, and honest representation of working functionality.past-date bookings, un-cascaded operator cancellations, missing React callback props, and misleading simulated GPS telemetry. Catching, rejecting, and re-engineering those parts ensured the final system prioritizes reliable seat allocation, strict server-side authorization, and honest representation of working functionality.
