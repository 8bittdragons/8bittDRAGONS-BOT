
"use strict";

const mongoose = require("mongoose");

const ticketCounterSchema = new mongoose.Schema({
  guildId: {
    type: String,
    required: true,
    unique: true
  },

  sequence: {
    type: Number,
    default: 0,
    min: 0
  }
}, {
  timestamps: true
});

module.exports = mongoose.model(
  "TicketCounter",
  ticketCounterSchema
);
