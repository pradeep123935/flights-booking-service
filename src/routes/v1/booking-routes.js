const express = require("express");
const { createBooking, getBooking, cancelBooking, BookingError } = require("../../services/booking-service");

const router = express.Router();
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const positiveInt = value => Number.isInteger(value) && value > 0 && value <= 2147483647;

router.param("id", (req, res, next, id) => {
  if (!/^\d+$/.test(id) || !positiveInt(Number(id))) {
    return res.status(400).json({ message: "Invalid booking ID" });
  }
  next();
});

router.post("/", async (req, res) => {
  const key = req.get("Idempotency-Key") || "";
  const { flightId, userId, noOfSeats = 1 } = req.body || {};
  if (!uuid.test(key) || ![flightId, userId, noOfSeats].every(positiveInt)) {
    return res.status(400).json({ message: "Send a UUID Idempotency-Key and positive integer flightId, userId, and noOfSeats" });
  }
  const { booking, created } = await createBooking(key.toLowerCase(), { flightId, userId, noOfSeats });
  return res.status(created ? 201 : 200).json({ data: booking });
});

router.get("/:id", async (req, res) => {
  res.json({ data: await getBooking(req.params.id) });
});

router.delete("/:id", async (req, res) => {
  res.json({ data: await cancelBooking(req.params.id) });
});

router.use((error, req, res, next) => {
  if (error instanceof BookingError) return res.status(error.status).json({ message: error.message });
  console.error("Booking operation failed:", error.name);
  return res.status(500).json({ message: "Booking operation failed. Retry the same request." });
});

module.exports = router;
