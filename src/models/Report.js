
"use strict";

const mongoose = require("mongoose");

const reportSchema = new mongoose.Schema({
  guildId: {
    type: String,
    required: true,
    index: true
  },
  reporterId: {
    type: String,
    required: true
  },
  reporterUsername: {
    type: String,
    required: true
  },
  reportedUserId: {
    type: String,
    required: true
  },
  reportedUsername: {
    type: String,
    required: true
  },
  reason: {
    type: String,
    required: true,
    maxlength: 1000,
    trim: true
  },
  evidenceUrl: {
    type: String,
    default: null
  },
  status: {
    type: String,
    enum: ["pending", "claimed", "resolved", "rejected"],
    default: "pending"
  },
  reportChannelId: {
    type: String,
    default: null
  },
  reportMessageId: {
    type: String,
    default: null
  },
  claimedBy: {
    type: String,
    default: null
  },
  resolvedBy: {
    type: String,
    default: null
  },
  resolutionNote: {
    type: String,
    default: null,
    maxlength: 500
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: false
});

reportSchema.index({ guildId: 1, reporterId: 1, createdAt: -1 });
reportSchema.index({ guildId: 1, reportedUserId: 1 });

module.exports = mongoose.model("Report", reportSchema);
