"use strict";

module.exports = {
  async up(query, types) {
    await query.addColumn("Bookings", "requestId", { type: types.UUID, unique: true });
  },
  async down(query) {
    await query.removeColumn("Bookings", "requestId");
  },
};
