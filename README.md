# CHALO!

\<div align="center">

### Intercity Bus Booking, Ticketing & Fleet Management Platform

**A smarter way to book bus tickets, manage seats, and handle bus operations — built with secure booking, real-time seat management, and AI-powered travel assistance.**

\





\


\</div>

---

## About CHALO!

**CHALO!** is a full-stack bus ticket booking and fleet management application built to make travelling easier for customers and bus management simpler for operators.

Customers can search for buses, select seats, book tickets, apply offers, and manage their bookings. Operators get a separate dashboard to manage buses, routes, passenger details, and customer feedback.

The main focus of this project is to make bus booking reliable, especially when multiple users try to book the same seat at the same time.

CHALO! also includes an AI-powered travel assistant called **CHALO! Help**, which helps customers and operators with their queries.

## Key Features

### Customer Features

- **Bus Search:** Search for available buses and find suitable travel options.
- **Interactive Seat Selection:** Select seats using separate Lower and Upper Sleeper Deck layouts.
- **Temporary Seat Reservation:** Seats are held for 2 minutes while customers complete their booking.
- **Passenger Details:** Add passenger information before confirming the booking.
- **Smart Offers:** Apply promotional codes such as `WEEKEND20`, `FIRSTCHALO`, and `STUDENT`.
- **Digital Boarding Pass:** View booking details and access booking references.
- **Booking Management:** View previous bookings and cancel eligible tickets.
- **Customer Reviews:** Submit ratings and feedback after completing a journey.
- **CHALO! Help:** Get travel assistance through the built-in AI chatbot.

### Operator Features

- **Operator Dashboard:** Manage bus operations from a separate dashboard.
- **Bus & Route Management:** Add and manage buses and travel routes.
- **Passenger Manifest:** View passenger details for each trip.
- **Booking Management:** Monitor bookings and seat availability.
- **Trip Cancellation:** Cancel trips with automatic booking cancellation and seat release.
- **Feedback Management:** View customer ratings and feedback.

### Security & Booking Reliability

- **JWT Authentication:** Secure user sessions using JSON Web Tokens.
- **OTP Verification:** Protect account recovery with time-limited OTP codes.
- **Role-Based Access:** Keep customer and operator features separate.
- **Concurrent Seat Protection:** Prevent multiple users from booking the same seat.
- **Idempotent Booking:** Prevent duplicate bookings when users retry confirmation requests.
- **Automatic Seat Release:** Release seats when the 2-minute hold expires.
- **Server-Side Fare Validation:** Verify promotional offers and fares on the backend.

---

## What Makes CHALO! Different?

CHALO! is not just a basic bus booking application. It also handles common problems that can happen when many users book tickets at the same time.

| Problem                                      | How CHALO! Handles It                                |
| :------------------------------------------- | :--------------------------------------------------- |
| Multiple users selecting the same seat       | Atomic seat locking prevents double booking.         |
| Users leaving during checkout                | Seats are automatically released after 2 minutes.    |
| Users clicking confirm multiple times        | Idempotency keys prevent duplicate bookings.         |
| Users accessing another person's booking     | Ownership checks protect booking details.            |
| Customers trying to access operator features | Role-based access control restricts access.          |
| Invalid promotional discounts                | Backend validates offers before confirming bookings. |
| AI service unavailable                       | CHALO! Help uses a built-in FAQ fallback system.     |
| Repeated OTP attempts                        | OTP verification includes a 5-attempt lockout.       |

---

## Tech Stack

### Frontend

\<div align="left"> \<img src="[https://skillicons.dev/icons?i=react,vite,js,css](https://skillicons.dev/icons?i=react,vite,js,css)" /> \</div>

| Technology | Purpose                                     |
| :--------- | :------------------------------------------ |
| React      | Building interactive user interfaces        |
| Vite       | Frontend development and production builds  |
| JavaScript | Application logic and API communication     |
| CSS3       | Responsive layouts, styling, and animations |

### Backend

\<div align="left"> \<img src="[https://skillicons.dev/icons?i=python,fastapi](https://skillicons.dev/icons?i=python,fastapi)" /> \</div>

| Technology        | Purpose                                                |
| :---------------- | :----------------------------------------------------- |
| Python            | Backend application logic                              |
| FastAPI           | Building REST APIs and handling requests               |
| SQLAlchemy        | Database operations and data management                |
| PostgreSQL        | Storing application data                               |
| SQLite            | Local development and testing                          |
| Google Gemini API | AI-powered travel assistance                           |
| Pytest            | Automated testing                                      |
| asyncio           | Handling asynchronous operations and concurrency tests |

### Integrations & Infrastructure

\<div align="left"> \<img src="[https://skillicons.dev/icons?i=vercel,render,git,github,docker](https://skillicons.dev/icons?i=vercel,render,git,github,docker)" /> \</div>

| Technology | Purpose                                |
| :--------- | :------------------------------------- |
| Vercel     | Frontend hosting and deployment        |
| Render     | Backend hosting and deployment         |
| Git        | Version control                        |
| GitHub     | Source code hosting                    |
| Docker     | Containerization and production builds |

---

## System Architecture

CHALO! follows a client-server architecture where the React frontend communicates with the FastAPI backend through REST APIs.

The backend handles authentication, bus management, seat reservations, bookings, promotional offers, and AI assistance. The database stores the information needed to manage users, buses, bookings, and passenger feedback.

```mermaid
flowchart TB
    A["Client Browser<br/>React + Vite<br/>Customer & Operator Interface"]

    A -->|"HTTPS / REST API<br/>JSON + JWT"| B["FastAPI Backend<br/>Application Server"]

    B --> C["Authentication & Security<br/>JWT • OTP • Role-Based Access"]
    B --> D["Bus & Route Management<br/>Search • Fleet Operations"]
    B --> E["Seat Inventory & Hold Engine<br/>Atomic Holds • 2-Minute TTL"]
    B --> F["Booking & Confirmation<br/>Idempotency • Ticket Generation"]
    B --> G["Fare & Promotion Engine<br/>WEEKEND20 • FIRSTCHALO • STUDENT"]
    B --> H["CHALO! Help<br/>AI Assistant + FAQ Fallback"]

    C --> I[("Database")]
    D --> I
    E --> I
    F --> I
    G --> I

    I --> J[("Users • Buses<br/>Seat Holds • Bookings<br/>Reviews • Audit Records")]

    H --> K["Google Gemini API"]

    F --> L["Digital Boarding Pass<br/>Booking Reference & Ticket Details"]
    D --> M["Operator Dashboard<br/>Passenger Manifest & Feedback"]
```

### Architecture Components

| Component          | Responsibility                                       |
| :----------------- | :--------------------------------------------------- |
| Client Browser     | Displays customer and operator interfaces            |
| FastAPI Backend    | Receives requests and handles application logic      |
| Authentication     | Manages login, JWT tokens, and OTP verification      |
| Bus Management     | Handles bus search and operator fleet operations     |
| Seat Inventory     | Manages seat availability and temporary reservations |
| Booking Service    | Confirms bookings and generates tickets              |
| Fare Engine        | Validates fares and promotional offers               |
| CHALO! Help        | Provides AI-powered assistance with FAQ fallback     |
| Database           | Stores users, buses, bookings, and reviews           |
| Operator Dashboard | Helps operators manage trips and passengers          |

### How the Booking Process Works

1. Customers search for available buses.
2. They select their preferred seats.
3. The backend temporarily holds the selected seats for 2 minutes.
4. Customers enter their passenger details and apply eligible offers.
5. The backend validates the booking and confirms the seats.
6. Booking information is saved in the database.
7. Customers receive their digital boarding pass.

---

## Booking Reliability & Testing

CHALO! includes a set of automated tests to check whether important booking operations work correctly.

The project includes **27 automated tests**, with all 27 passing in the reported test run.

| Test                         | What It Checks                                                  | Expected Result                               |
| :--------------------------- | :-------------------------------------------------------------- | :-------------------------------------------- |
| G1 - Concurrent Seat Booking | 20 users request the same seat simultaneously                   | 1 successful hold and 19 rejected requests    |
| G2 - Seat Hold Expiration    | A user tries to confirm an expired hold                         | Seat is released and confirmation is rejected |
| G3 - Idempotent Confirmation | Multiple requests use the same idempotency key                  | Only 1 booking is created                     |
| G4 - Access Control          | Users try to access another user's booking or operator features | Unauthorized requests are rejected            |
| G5 - Data & Business Rules   | Inventory, promotions, OTP limits, and AI fallback              | Application rules are verified                |

### Important HTTP Responses

| Status Code     | Meaning                             |
| :-------------- | :---------------------------------- |
| `201 Created`   | Seat hold successfully created      |
| `403 Forbidden` | User does not have permission       |
| `409 Conflict`  | Seat is already held or unavailable |
| `410 Gone`      | Seat hold has expired               |

---

## Project Structure

```text
CHALO/
│
├── backend/
│   ├── main.py
│   ├── requirements.txt
│   ├── tests/
│   │   └── test_gates.py
│   └── ...
│
├── frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── ...
│
├── live_gate_test.py
├── README.md
└── PROMPTS.md
```

---

## Local Development Setup

Follow these steps to run CHALO! on your local machine.

### 1. Clone the Repository

```bash
git clone https://github.com/Sai-Likitha-Madisetty/CHALO.git

cd CHALO
```

### 2. Start the Backend

```bash
cd backend

python -m venv .venv
```

Activate the virtual environment.

**Windows PowerShell:**

```powershell
.\.venv\Scripts\Activate.ps1
```

**macOS / Linux:**

```bash
source .venv/bin/activate
```

Install the required packages:

```bash
pip install -r requirements.txt
```

Start the FastAPI server:

```bash
uvicorn main:app --reload
```

Backend URL:

```text
http://127.0.0.1:8000
```

API documentation:

```text
http://127.0.0.1:8000/docs
```

### 3. Start the Frontend

Open another terminal from the project root:

```bash
cd CHALO/frontend
```

Install dependencies:

```bash
npm install
```

Configure the backend URL in your frontend `.env` file:

```env
VITE_API_URL=http://127.0.0.1:8000
```

Start the frontend:

```bash
npm run dev
```

### 4. Run Automated Tests

From the backend directory:

```bash
pytest -v
```

---

## Live Application

| Component   | Platform | Link                                                              |
| :---------- | :------- | :---------------------------------------------------------------- |
| Frontend    | Vercel   | [Open CHALO!](https://chalo-likitha24.vercel.app)                 |
| Backend     | Render   | [Backend Service](https://chalo-backend-cdyk.onrender.com)        |
| Source Code | GitHub   | [View Repository](https://github.com/Sai-Likitha-Madisetty/CHALO) |

---

## Project Highlights

- Built a complete bus booking application with separate customer and operator workflows.
- Implemented concurrency-safe seat reservation to prevent double bookings.
- Added automatic seat release using a 2-minute reservation timer.
- Implemented idempotent booking confirmation to prevent duplicate bookings.
- Developed an AI-powered travel assistant with a fallback response system.
- Added server-side fare validation and promotional offers.
- Created automated tests to verify important booking and security rules.

---

\<div align="center">

### CHALO! — Travel Made Simple.

**Book your seat. Plan your journey. Travel with confidence.**

If you like this project, consider giving the repository a ⭐ on GitHub.

\</div>
