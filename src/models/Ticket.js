
"use strict";

const mongoose = require("mongoose");

const ticketSchema = new mongoose.Schema(
  {
    guildId: {
      type: String,
      required: true
    },

    channelId: {
      type: String,
      required: true,
      unique: true
    },

    ticketNumber: {
      type: Number,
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

    category: {
      type: String,
      enum: [
        "member_report",
        "general_support",
        "technical_issue",
        "staff_assistance"
      ],
      required: true
    },

    description: {
      type: String,
      required: true,
      maxlength: 2000
    },

    status: {
      type: String,
      enum: ["open", "claimed", "closed"],
      default: "open"
    },

    claimedBy: {
      type: String,
      default: null
    },

    closedBy: {
      type: String,
      default: null
    },

    closedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

ticketSchema.index({ guildId: 1, ticketNumber: 1 }, {
  unique: true
});

ticketSchema.index({ guildId: 1, userId: 1, status: 1 });

module.exports = mongoose.model("Ticket", ticketSchema);
