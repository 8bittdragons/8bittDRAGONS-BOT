
"use strict";

const mongoose = require("mongoose");

const communityMilestoneSchema = new mongoose.Schema({
  guildId: {
    type: String,
    required: true
  },
  milestone: {
    type: Number,
    required: true
  },
  announcedAt: {
    type: Date,
    default: Date.now
  }
});

communityMilestoneSchema.index(
  { guildId: 1, milestone: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  "CommunityMilestone",
  communityMilestoneSchema
);
