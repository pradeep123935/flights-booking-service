const { Booking, sequelize } = require("../models");
const { BOOKING_STATUS } = require("../utils/common/enums");

class BookingError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function updateInventory(booking, method) {
  const { FLIGHTS_SERVICE_URL, INVENTORY_TOKEN } = process.env;
  if (!FLIGHTS_SERVICE_URL || !INVENTORY_TOKEN) {
    throw new BookingError(503, "Inventory connection is not configured");
  }

  let response;
  try {
    const url = new URL("/api/v1/inventory/" + booking.requestId, FLIGHTS_SERVICE_URL);
    response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", "X-Inventory-Token": INVENTORY_TOKEN },
      body: JSON.stringify({ flightId: booking.flightId, seats: booking.noOfSeats }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new BookingError(503, "Inventory service unavailable. Retry the same request.");
  }

  if (method === "DELETE" && (response.status === 204 || response.status === 404)) return;
  if ([404, 409, 422].includes(response.status)) {
    const result = await response.json().catch(() => ({}));
    throw new BookingError(response.status, result.message || "Inventory rejected the request");
  }
  if (response.ok && method === "PUT") {
    const result = await response.json().catch(() => ({}));
    if (Number.isInteger(result.totalCost) && result.totalCost >= 0 && result.totalCost <= 2147483647) {
      return result.totalCost;
    }
  }

  throw new BookingError(503, "Inventory service unavailable. Retry the same request.");
}

async function createBooking(requestId, data) {
  // Persist the intent before calling inventory so retries use the same reservation ID.
  const [intent, created] = await Booking.findOrCreate({
    where: { requestId },
    defaults: { ...data, totalCost: 0, status: BOOKING_STATUS.INITIATED },
  });
  const booking = await sequelize.transaction(async transaction => {
    const row = await Booking.findByPk(intent.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (["flightId", "userId", "noOfSeats"].some(field => row[field] !== data[field])) {
      throw new BookingError(409, "Idempotency key already used with different booking details");
    }
    if (row.status === BOOKING_STATUS.CANCELLED) throw new BookingError(409, "Booking is cancelled");
    if (row.status === BOOKING_STATUS.BOOKED) return row;

    const totalCost = await updateInventory(row, "PUT");
    return row.update({ totalCost, status: BOOKING_STATUS.BOOKED }, { transaction });
  });
  return { booking, created };
}

async function getBooking(id, options) {
  const booking = await Booking.findByPk(id, options);
  if (!booking) throw new BookingError(404, "Booking not found");
  return booking;
}

async function cancelBooking(id) {
  return sequelize.transaction(async transaction => {
    const booking = await getBooking(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (booking.status === BOOKING_STATUS.CANCELLED) return booking;
    if (!booking.requestId && booking.status === BOOKING_STATUS.BOOKED) {
      throw new BookingError(409, "This legacy booking has no inventory reservation to release");
    }
    if (booking.requestId) await updateInventory(booking, "DELETE");
    return booking.update({ status: BOOKING_STATUS.CANCELLED }, { transaction });
  });
}

module.exports = { createBooking, getBooking, cancelBooking, BookingError };
