# Flights booking service

Creates, retrieves, and cancels flight bookings. The [flights service](https://github.com/pradeep123935/flights-service) owns inventory and calculates the fare. Creating a booking confirms the reservation immediately.

## Technology stack

- Node.js and Express 5 for HTTP APIs.
- Sequelize 6 and Sequelize CLI for models, transactions, and migrations.
- The `mysql2` driver with Sequelize's MySQL dialect. MariaDB was used for local integration testing. `DATABASE_URL` selects the database server.
- dotenv for local configuration and Winston for application logging.

## Local setup

Use Node.js 20 or later and a running MySQL-compatible server. Create the database and an application user with permissions on that database. Copy `.env.example` to `.env` and set `DATABASE_URL` using that user's credentials. Use separate databases for the two services and set the same `INVENTORY_TOKEN` in both.

```sh
npm ci
npx sequelize-cli db:migrate
npm start
```

The example configuration uses database `bookings` and port `3001`. Start the flights service first and set `FLIGHTS_SERVICE_URL` to its base URL.

## Booking API

| Method and path | Purpose |
| --- | --- |
| `GET /api/v1/info` | Check that the HTTP server is up |
| `POST /api/v1/bookings` | Create a booking and reserve seats |
| `GET /api/v1/bookings/:id` | Retrieve a booking by its numeric ID |
| `DELETE /api/v1/bookings/:id` | Cancel a booking and restore its seats |

Create requests require a UUID in the `Idempotency-Key` header and positive integer `flightId`, `userId`, and `noOfSeats` values. If omitted, `noOfSeats` defaults to 1. Use a new key for each new booking. Retry the same body with the same key after a timeout or a temporary error. The service stores the booking intent before contacting inventory, so a retry can recover that reservation without taking seats twice. A key reused with different details returns `409`.

A successful response contains the booking under `data`, including its numeric ID, status, and fare. Cancellation returns the booking with status `cancelled`. Cancelling an already cancelled booking returns the same status.

## Concurrent bookings and retries

A unique database constraint on the request UUID ensures that simultaneous requests with the same idempotency key share one booking. The service records the booking intent first, then locks the booking row while it reserves seats or cancels. A retry with the same key and payload reuses the reservation UUID. A different payload with the same key receives `409 Conflict`.

The flights service locks the flight row and checks available seats inside the inventory transaction. If different booking requests compete for the last seat, only one succeeds. Cancellation uses the same reservation UUID so repeated requests restore inventory only once.

## Try a booking

Use a flight ID from the flights service and generate a new UUID for the header. The values below are examples.

```sh
curl -X POST http://localhost:3001/api/v1/bookings \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 62f58306-4d6c-4f9f-a4d6-12369fca8301' \
  -d '{"flightId":1,"userId":1,"noOfSeats":2}'
```

Repeat the same POST to verify it returns the same booking ID. Use that ID in the GET and DELETE routes, then check that the flight's availability went back up.

This local backend uses caller-supplied user IDs. Customer authentication and payment processing are outside the demo flow.
