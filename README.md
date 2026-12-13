# Event Seat Booking — Cookspace Technologies Take-Home Task

An event seat-booking API, background ticket worker, and live web frontend built with NestJS, PostgreSQL, Redis, and BullMQ.

---

## How do I run your project?

Prerequisites: **Docker** and **Node.js 20+**.

```bash
npm install
npm run setup     # Starts Postgres (5440) and Redis (6390), creates tables, seeds Event #1 (5 seats)
npm run dev       # Starts the API + frontend (cyan) and BullMQ worker (magenta)
```

- **Web Frontend:** Open [http://localhost:3030](http://localhost:3030) to view live seat availability, reserve a seat, watch `GET /bookings/:id` poll until the ticket code is ready, look up bookings by ID, or run a 20-request concurrency demo.
- **Health check:** `curl http://localhost:3030/health`
- **Reset database & queue:** `npm run db:reset`

With `npm run dev` running in one terminal, run both verification suites in a second terminal:

```bash
npm run test:seats
npm run test:speed
```

---

## Architecture & Endpoints

- `GET /` — Serves the static frontend from `public/`.
- `GET /health` — Lightweight liveness check (untouched).
- `GET /events` & `GET /events/:id` — Returns event capacity, remaining seats, and current bookings for the UI.
- `POST /events/:id/book` — Atomically validates capacity & email uniqueness inside a PostgreSQL transaction, inserts a `pending` booking, enqueues a `generate-ticket` job to BullMQ, and responds immediately (`201 Created`).
- `GET /bookings/:id` — Returns the booking details, current `status` (`pending` or `confirmed`), and `ticketCode` once generated (`404` if not found).
- `src/worker.ts` — Consumes `generate-ticket` jobs from Redis, runs `generateTicket(bookingId, name)` (`src/tickets/ticket.generator.ts`, unmodified), and updates the booking row to `confirmed` with the generated `ticket_code`.

### Schema change (`db/schema.sql`)

Added a case-insensitive unique index on `bookings`:

```sql
CREATE UNIQUE INDEX bookings_event_email_uidx ON bookings (event_id, LOWER(email));
```

This enforces at the database level that the same email address cannot book the same event more than once, even under simultaneous requests.

---

## Task Questions

### 1. How do I run your project?

Install dependencies with `npm install`, start Postgres and Redis and seed the database with `npm run setup`, and launch both the API server (with the web frontend at `http://localhost:3030`) and the background worker with `npm run dev`. Then run `npm run test:seats` and `npm run test:speed` in a separate terminal.

### 2. How do you stop more people booking than there are seats? Name what you used, and tell us what would go wrong if you removed it.

Inside `POST /events/:id/book`, I wrapped the seat check and booking insert in a PostgreSQL transaction (`db.transaction`) and locked the target event row with `SELECT ... FROM events WHERE id = $1 FOR UPDATE`. `FOR UPDATE` acquires a row-level exclusive lock on that event row until the transaction commits or rolls back, which forces concurrent requests for the same event to check the current booking count and insert one at a time. If `FOR UPDATE` were removed, concurrent transactions running under PostgreSQL's default `READ COMMITTED` isolation level would all read the same initial count (fewer than 5 bookings) before any of them committed, allowing more than 5 people to pass the capacity check and overbook the event.

### 3. Why can the ticket generator not run inside the booking endpoint? What exactly is it holding up?

`generateTicket()` executes a synchronous, CPU-bound SHA-256 loop for ~3 seconds (`while (Date.now() - startedAt < 3000)`) followed by synchronous disk I/O (`writeFileSync`). Because Node.js runs JavaScript on a single-threaded event loop, calling `generateTicket()` inside the HTTP request handler blocks the entire API process's event loop for ~3 seconds per booking. That holds up both the booking caller (violating the instant-response rule) and every other incoming request on the API—including `GET /health` and `GET /bookings/:id`—until the synchronous loop finishes. Moving it to the separate BullMQ worker process (`src/worker.ts`) keeps the API event loop completely free.

### 4. If the ticket generation fails or the server restarts halfway through, what does your code do right now?

Because the booking is committed to PostgreSQL with `status = 'pending'` and then pushed to BullMQ (which is configured in `src/tickets/tickets.queue.ts` with `attempts: 3` and exponential backoff), a transient error in the worker will be retried up to 3 times. If all 3 attempts fail, the booking remains in PostgreSQL with `status = 'pending'` and `ticket_code = NULL`, still occupying one of the event's seats, with no dead-letter cleanup or status transition to `'failed'`. If the worker process restarts mid-job, Redis/BullMQ retains the job and re-delivers it once the lock expires so the ticket still gets generated; however, if the API process crashes in the narrow window after the Postgres transaction commits and before `tickets.add()` succeeds (or if Redis is down at that moment), the booking stays `'pending'` in Postgres without a queued job.

### 5. Where did you use AI, and name one thing it gave you that you changed, and why.

AI was used to help draft the NestJS controller endpoints, the frontend UI in `public/`, and this README. One concrete thing changed from the initial draft was moving `await this.tickets.add(...)` outside and **after** `this.db.transaction(...)` instead of calling it inside the transaction callback—and also explicitly catching PostgreSQL unique-constraint error `23505` outside the transaction. Enqueuing the BullMQ job inside the transaction creates a race where the separate worker process can pick up the job before Postgres commits, causing the worker's `UPDATE bookings` to miss the row; moving it after commit ensures the row is visible before the worker runs, while catching `23505` guarantees concurrent duplicate emails return `409 Conflict` instead of an unhandled `500`.
