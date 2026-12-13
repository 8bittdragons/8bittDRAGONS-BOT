
"use strict";

const mongoose = require("mongoose");

const dailyRewardSchema = new mongoose.Schema({
  guildId: {
    type: String,
    required: true
  },
  userId: {
    type: String,
    required: true
  },
  lastClaimAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

dailyRewardSchema.index(
  { guildId: 1, userId: 1 },
  { unique: true }
);

module.exports = mongoose.model("DailyReward", dailyRewardSchema);
