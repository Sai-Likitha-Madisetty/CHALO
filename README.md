# CHALO! — intercity bus seat booking

CHALO! is a full-stack travel booking app for browsing intercity bus routes, placing timed seat holds, confirming tickets idempotently, and managing operator routes. The React + Vite frontend lives in `frontend/`; the FastAPI backend lives in `backend/`.

## Run the full stack locally

Start the API in a terminal:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload
```

By default the backend uses SQLite at `backend/chalo.db`, seeds six demo routes on startup when the database has no routes (including a high-demand route with four seats left), and listens on `http://localhost:8000`. Configure `DATABASE_URL` to use PostgreSQL instead, for example:

```powershell
$env:DATABASE_URL = "postgresql+psycopg2://chalo:password@localhost:5432/chalo"
$env:JWT_SECRET_KEY = "replace-this-with-a-long-random-secret"
uvicorn main:app --reload
```

Then start the frontend in a second terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

By default, Vite proxies `/api` requests to `http://localhost:8000`. Set `VITE_API_PROXY_TARGET` to your FastAPI origin during local development, or `VITE_API_URL` to the deployed API origin when building the static frontend. The backend must allow the frontend origin through CORS when using a separate deployed domain. FastAPI seeds the demo operator account `demo@chalo.in` / `Demo@1234`; use the frontend's Quick Demo Login for a token.

## API contract used by the frontend

- `POST /api/auth/register` and `POST /api/auth/login` return an `access_token` (or `token`) and optionally a `user`.
- `POST /api/auth/demo` returns a demo `access_token` and optionally a `user`.
- `GET /api/buses` returns a list of routes. Each route should include `id`, `route_name`, `origin`, `destination`, `bus_type`, `departure_time`, `price_inr`, `total_seats`, and `available_seats`.
- `GET /api/buses/{bus_id}/audit` returns `total_seats`, `available_seats`, `active_holds_seats`, `confirmed_seats`, and `is_balanced`.
- `POST /api/buses/{bus_id}/hold` accepts `{ "seats_count": number }` and returns a hold including `id`, `seats_count`, and `expires_at`.
- `GET /api/holds/me` and `GET /api/bookings/me` return the authenticated user's holds and bookings.
- `POST /api/holds/{hold_id}/confirm` accepts `idempotency_key` in the body and `Idempotency-Key` header.
- `POST /api/holds/{hold_id}/cancel`, `POST /api/bookings/{booking_id}/cancel`, and `POST /api/buses` provide cancellation and operator route creation.

The backend is authoritative for ownership, inventory locking, expiry, and idempotency. Client-side timers and audit displays are for responsive feedback and visibility only.

## Backend architecture and booking guarantees

The backend uses SQLAlchemy models for `users`, `buses`, `holds`, and `bookings`. Route handlers are deliberately synchronous SQLAlchemy transactions; FastAPI dispatches them through its worker pool. All inventory changes and expiries run in a database transaction:

1. **G1 — No oversell:** PostgreSQL operations lock the bus row with `SELECT ... FOR UPDATE`, then apply a conditional inventory decrement. A database `CHECK` also enforces `0 <= available_seats <= total_seats`; insufficient capacity returns `409`.
2. **G2 — Hold expiry:** holds expire after 120 seconds. Availability/listing, audit, hold, confirmation, and booking reads lazily expire holds, restore inventory while locking affected bus rows in stable ID order, and a FastAPI lifespan task repeats the sweep every 15 seconds.
3. **G3 — Idempotent confirmation:** the booking table has unique constraints on both hold and idempotency key. Confirmation accepts the key from the `Idempotency-Key` header or JSON body; duplicate-key races return the persisted booking.
4. **G4 — Ownership:** protected routes validate bearer JWTs, and hold/booking confirmation or cancellation checks the stored owner before mutation.
5. **G5 — Reconciliation:** hold and booking cancellations restore inventory in the locked bus transaction. `GET /api/buses/{bus_id}/audit` reports availability, active unexpired holds, confirmed bookings, and whether their sum equals capacity.

SQLite is only a local fallback when `DATABASE_URL` is unset. It uses an immediate write transaction for deterministic local concurrent writes; production deployments should use PostgreSQL for row-level locking and throughput.

## Render deployment

The root `render.yaml` provisions a Render PostgreSQL database, FastAPI web service, and React static site. From the repository root, create a Blueprint in Render and point it at this repository; Render uses the blueprint build/start commands and generated `JWT_SECRET_KEY`. Confirm `FRONTEND_URL` and `VITE_API_URL` match the generated service hostnames if you rename either Render service. For manual setup:

- **PostgreSQL:** create a database and pass its internal connection string as `DATABASE_URL` (SQLAlchemy URI: `postgresql+psycopg2://...`).
- **Backend Web Service:** root directory `.`, build `pip install -r backend/requirements.txt`, start `cd backend && uvicorn main:app --host 0.0.0.0 --port $PORT`; set `DATABASE_URL`, a random `JWT_SECRET_KEY`, and `FRONTEND_URL`.
- **Frontend Static Site:** build `cd frontend && npm install && npm run build`, publish `frontend/dist`, and set `VITE_API_URL` to the backend's public HTTPS origin.

Run the backend gate suite from the backend directory with `pytest -q`.

## Deployment

Build the static site with `npm run build`; publish `frontend/dist` as the Render Static Site output directory. Set `VITE_API_URL` to the deployed FastAPI service URL before building. Configure FastAPI CORS for the deployed static-site origin.

### Vercel frontend

Set the Vercel project root to `frontend`, use `npm run build` with `dist` as the output directory, and set `VITE_API_URL` to the public HTTPS origin of the FastAPI service. The Vercel rewrite serves the SPA entry point for client-side routes. Set the backend's `FRONTEND_URL` to the deployed Vercel site origin so its CORS policy allows browser requests.
