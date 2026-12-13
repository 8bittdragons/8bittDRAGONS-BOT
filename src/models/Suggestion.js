
const mongoose = require("mongoose");

const suggestionSchema = new mongoose.Schema(
  {
    guildId: {
      type: String,
      required: true,
      index: true
    },

    channelId: {
      type: String,
      required: true
    },

    messageId: {
      type: String,
      default: null
    },

    userId: {
      type: String,
      required: true
    },

    username: {
      type: String,
      required: true
    },

    suggestion: {
      type: String,
      required: true,
      maxlength: 1000
    },

    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending"
    },

    upvotes: {
      type: [String],
      default: []
    },

    downvotes: {
      type: [String],
      default: []
    },

    reviewedBy: {
      type: String,
      default: null
    },

    reviewedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model(
  "Suggestion",
  suggestionSchema
);
