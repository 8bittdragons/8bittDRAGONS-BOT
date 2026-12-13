
"use strict";

const {
  EmbedBuilder,
  Events
} = require("discord.js");

const https = require("https");
const { parseStringPromise } = require("xml2js");
const YouTubeVideo = require("../models/YouTubeVideo");

const CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID;
const ANNOUNCE_CHANNEL_ID = process.env.YOUTUBE_ANNOUNCE_CHANNEL_ID;
const GUILD_ID = process.env.GUILD_ID;

const POLL_INTERVAL = Math.max(
  60000,
  Number(process.env.YOUTUBE_POLL_INTERVAL) || 120000
);

let isChecking = false;
let isFirstCheck = true;

function fetchRSSFeed() {
  return new Promise((resolve, reject) => {
    const url =
      `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;

    const request = https.get(
      url,
      {
        headers: {
          "User-Agent": "Mozilla/5.0"
        },
        timeout: 15000
      },
      response => {
        if (response.statusCode !== 200) {
          response.resume();
          return reject(
            new Error(`YouTube RSS returned HTTP ${response.statusCode}`)
          );
        }

        let data = "";

        response.setEncoding("utf8");

        response.on("data", chunk => {
          data += chunk;
        });

        response.on("end", () => resolve(data));
        response.on("error", reject);
      }
    );

    request.on("timeout", () => {
      request.destroy(new Error("YouTube RSS request timed out."));
    });

    request.on("error", reject);
  });
}

async function getVideos() {
  const xml = await fetchRSSFeed();
  const parsed = await parseStringPromise(xml);

  const entries = parsed.feed?.entry || [];

  return entries
    .map(entry => {
      const videoId = entry["yt:videoId"]?.[0];

      return {
        videoId,
        title: entry.title?.[0] || "New YouTube Video",
        videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
        publishedAt: entry.published?.[0]
          ? new Date(entry.published[0])
          : null
      };
    })
    .filter(video => video.videoId);
}

// First run: save existing videos without announcing them.
async function saveInitialVideos(guildId, videos) {
  for (const video of videos) {
    try {
      await YouTubeVideo.updateOne(
        {
          guildId,
          videoId: video.videoId
        },
        {
          $setOnInsert: {
            guildId,
            videoId: video.videoId,
            title: video.title,
            videoUrl: video.videoUrl,
            publishedAt: video.publishedAt,
            announcedAt: new Date()
          }
        },
        {
          upsert: true
        }
      );
    } catch (error) {
      if (error.code !== 11000) {
        throw error;
      }
    }
  }

  console.log(
    `YouTube: Initial setup complete. ${videos.length} existing videos saved.`
  );
}

async function checkYouTubeUpdates(client) {
  if (isChecking) return;

  isChecking = true;

  try {
    const guild = await client.guilds.fetch(GUILD_ID);

    if (!guild) {
      console.error("YouTube: Configured Discord server not found.");
      return;
    }

    const channel = await guild.channels.fetch(ANNOUNCE_CHANNEL_ID);

    if (
      !channel ||
      !channel.isTextBased() ||
      typeof channel.send !== "function"
    ) {
      console.error("YouTube: Announcement channel not found or is not a text channel.");
      return;
    }

    const videos = await getVideos();

    if (videos.length === 0) {
      console.log("YouTube: No videos found in RSS feed.");
      return;
    }

    // On the first check, save current videos without announcements.
    if (isFirstCheck) {
      const existingCount = await YouTubeVideo.countDocuments({
        guildId: guild.id
      });

      if (existingCount === 0) {
        await saveInitialVideos(guild.id, videos);
        isFirstCheck = false;
        return;
      }

      isFirstCheck = false;
    }

    // Oldest first, so multiple new uploads appear in order.
    for (const video of [...videos].reverse()) {
      const existing = await YouTubeVideo.findOne({
        guildId: guild.id,
        videoId: video.videoId
      });

      if (existing) continue;

      const embed = new EmbedBuilder()
        .setColor(0xFF0000)
        .setTitle("🐉 NEW VIDEO DROP!")
        .setDescription(
          `**${video.title}**\n\n` +
          "🔥 A new video has landed on 8BITTDRAGONS!\n\n" +
          `🎬 [WATCH NOW](${video.videoUrl})`
        )
        .setURL(video.videoUrl)
        .setThumbnail(
          `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`
        )
        .setFooter({
          text: "8BITTDRAGONS • Subscribe and support the channel!"
        })
        .setTimestamp(video.publishedAt || new Date());

      await channel.send({
        content: "🚨 @everyone **8BITTDRAGONS uploaded a new video!**",
        embeds: [embed],
        allowedMentions: {
          parse: ["everyone"]
        }
      });

      await YouTubeVideo.create({
        guildId: guild.id,
        videoId: video.videoId,
        title: video.title,
        videoUrl: video.videoUrl,
        publishedAt: video.publishedAt,
        announcedAt: new Date()
      });

      console.log(`✅ YouTube announcement sent: ${video.title}`);
    }
  } catch (error) {
    if (error.code === 11000) {
      console.log("YouTube: Duplicate video detected.");
    } else {
      console.error("YouTube notification error:", error.message);
    }
  } finally {
    isChecking = false;
  }
}

module.exports = (client) => {
  if (!CHANNEL_ID || !ANNOUNCE_CHANNEL_ID || !GUILD_ID) {
    console.error(
      "YouTube: Missing YOUTUBE_CHANNEL_ID, YOUTUBE_ANNOUNCE_CHANNEL_ID or GUILD_ID in .env"
    );
    return;
  }

  console.log("🐉 YouTube notification system waiting for Discord login...");

  // Start only after Discord is fully ready.
  client.once(Events.ClientReady, async () => {
    console.log("✅ YouTube notification system connected.");

    // First check establishes the existing-video baseline.
    await checkYouTubeUpdates(client);

    // Check for new uploads at the configured interval.
    setInterval(() => {
      checkYouTubeUpdates(client);
    }, POLL_INTERVAL);

    console.log(
      `⏰ YouTube automatic checking enabled (${POLL_INTERVAL / 1000} seconds).`
    );
  });
};
