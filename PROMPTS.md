# Prompt and engineering log

Use this file to document AI-assisted implementation decisions, discovered bugs, and architectural fixes.

## CHALO! backend architecture decisions

- The API mirrors the frontend's `src/api.js` contract: JSON auth, list and audit routes, `seats_count` hold payloads, current-user hold/booking lists, dual-location idempotency keys, cancellation routes, and operator route creation.
- PostgreSQL is the production database. Bus inventory is locked with `SELECT FOR UPDATE` and decremented by a conditional SQL update; database constraints independently enforce valid capacity and unique confirmation keys. SQLite is retained only as an unset-`DATABASE_URL` local fallback.
- Lazy expiry and the 15-second lifespan sweeper share one SQL cleanup helper. Affected buses are locked in sorted ID order before expired hold rows are rechecked and inventory is restored.
- Confirmation validates ownership, checks for an existing idempotency result, then locks inventory/hold state and commits one booking. The unique database constraints and `IntegrityError` recovery handle concurrent retries.
- Demo seed inventory creates actual confirmed booking/hold records for already-booked seats, so the audit equation reconciles against persisted records instead of fabricated counts.

## Edge cases caught while connecting the frontend

- The frontend sends login and registration as JSON (not OAuth form data); the API accepts those JSON bodies.
- Confirmation sends the idempotency UUID in both JSON and `Idempotency-Key`; the header takes precedence and body-only requests are also accepted.
- SQLite drops timezone metadata from `DateTime` results, so API hold and ticket serialization normalizes those timestamps to UTC before returning them.
- Existing bookings are returned for repeated confirmation requests, including concurrent unique-key races, so retry UI receives the original booking ID and record.

## Entry template

### Date

YYYY-MM-DD

### Prompt / task

What was requested?

### Changes made

- Files or behaviors changed

### Bugs caught

- How the issue was reproduced and corrected

### Architectural decisions

- Decision and rationale

### Validation

- Commands and results