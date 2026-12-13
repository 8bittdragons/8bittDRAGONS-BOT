
"use strict";

const mongoose = require("mongoose");

const youtubeVideoSchema = new mongoose.Schema(
  {
    guildId: {
      type: String,
      required: true
    },

    videoId: {
      type: String,
      required: true
    },

    title: {
      type: String,
      default: "New YouTube Video"
    },

    videoUrl: {
      type: String,
      required: true
    },

    publishedAt: {
      type: Date,
      default: null
    },

    announcedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

// Prevent duplicate announcements.
youtubeVideoSchema.index(
  { guildId: 1, videoId: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  "YouTubeVideo",
  youtubeVideoSchema
);
