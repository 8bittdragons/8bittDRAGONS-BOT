
"use strict";

const mongoose = require("mongoose");

const xpSchema = new mongoose.Schema({
  guildId: {
    type: String,
    required: true
  },

  userId: {
    type: String,
    required: true
  },

  username: {
    type: String,
    default: "Unknown"
  },

  xp: {
    type: Number,
    default: 0,
    min: 0
  },

  level: {
    type: Number,
    default: 0,
    min: 0
  },

  totalMessages: {
    type: Number,
    default: 0,
    min: 0
  },

  lastMessageAt: {
    type: Date,
    default: null
  }

}, {
  timestamps: true
});

// One XP record per member per server.
xpSchema.index(
  { guildId: 1, userId: 1 },
  { unique: true }
);

// Helps retrieve leaderboard members efficiently.
xpSchema.index(
  { guildId: 1, xp: -1, level: -1 }
);

module.exports = mongoose.model("XP", xpSchema);
