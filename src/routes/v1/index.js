const express = require("express");

const { InfoController } = require("../../controllers");
const router = express.Router();

router.use("/bookings", require("./booking-routes"));
router.get("/info", InfoController.info);

module.exports = router;
