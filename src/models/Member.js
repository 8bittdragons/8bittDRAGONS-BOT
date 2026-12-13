
"use strict";

const mongoose = require("mongoose");

// Warning history
const warningSchema = new mongoose.Schema({
  reason: { type: String, required: true, maxlength: 500 },
  moderatorId: { type: String, required: true },
  moderatorTag: { type: String, required: true },
  warnedAt: { type: Date, default: Date.now }
}, { _id: true });

// Timeout history
const timeoutSchema = new mongoose.Schema({
  reason: { type: String, required: true, maxlength: 500, trim: true },
  moderatorId: { type: String, required: true },
  moderatorTag: { type: String, required: true, trim: true },
  durationMinutes: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
  removedAt: { type: Date, default: null},
  removedBy: { type: String, default: null},
  removalReason: { type: String, default: null, maxlength: 500, trim: true}
}, { _id: true });

// Kick history
const kickSchema = new mongoose.Schema({
  reason: { type: String, required: true, maxlength: 500 },
  moderatorId: { type: String, required: true },
  moderatorTag: { type: String, required: true },
  kickedAt: { type: Date, default: Date.now }
}, { _id: true });

// Ban and unban history
const banSchema = new mongoose.Schema({
  reason: {
    type: String,
    required: true,
    maxlength: 500
  },
  moderatorId: {
    type: String,
    required: true
  },
  moderatorTag: {
    type: String,
    required: true
  },
  bannedAt: {
    type: Date,
    default: Date.now
  },
  unbannedAt: {
    type: Date,
    default: null
  },
  unbannedBy: {
    type: String,
    default: null
  },
  unbanReason: {
    type: String,
    default: null,
    maxlength: 500
  }
}, { _id: true });

// Main member schema
const memberSchema = new mongoose.Schema({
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
    required: true
  },
  accountCreatedAt: {
    type: Date,
    default: null
  },
  joinedAt: {
    type: Date,
    default: null
  },
  leftAt: {
    type: Date,
    default: null
  },
  joinCount: {
    type: Number,
    default: 1,
    min: 0
  },
  isMember: {
    type: Boolean,
    default: true
  },

  // Rules verification
  isVerified: {
    type: Boolean,
    default: false
  },
  verifiedAt: {
    type: Date,
    default: null
  },

  // Member introduction
introductions: {
  content: {
    type: String,
    default: null,
    maxlength: 2000
  },
  channelId: {
    type: String,
    default: null
  },
  messageId: {
    type: String,
    default: null
  },
  submittedAt: {
    type: Date,
    default: null
  },
  isSubmitted: {
    type: Boolean,
    default: false
  }
},

  // Moderation history
  warnings: {
    type: [warningSchema],
    default: []
  },
  timeouts: {
    type: [timeoutSchema],
    default: []
  },
  kicks: {
    type: [kickSchema],
    default: []
  },
  bans: {
    type: [banSchema],
    default: []
  }

}, {
  timestamps: true
});

// One record per user in each Discord server
memberSchema.index(
  { guildId: 1, userId: 1 },
  { unique: true }
);

module.exports = mongoose.model("Member", memberSchema);
