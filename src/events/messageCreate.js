
"use strict";

const {
  Events,
  PermissionFlagsBits,
  EmbedBuilder
} = require("discord.js");

const { detectScam } = require("../utils/scamDetector");
const Member = require("../models/Member");

// =====================================
// SECURITY CONFIGURATION
// =====================================

const spamTracker = new Map();

const SPAM_LIMIT = 5;
const SPAM_WINDOW = 6000;
const TIMEOUT_DURATION = 10 * 60 * 1000;

// =====================================
// MESSAGE EVENT
// =====================================

module.exports = (client) => {
  client.on(Events.MessageCreate, async (message) => {
    try {
      if (!message.guild || message.author.bot || message.system) return;

      const member = message.member;
      if (!member) return;

      // =====================================
      // 1. ANTI-SCAM CHECK
      // Check all members, including moderators.
      // =====================================

      const scamResult = detectScam(message.content);

      if (scamResult.detected) {
        console.log(`🚨 Scam detected: ${message.author.tag}`);

        const deleted = await deleteMessage(message);
        let timeoutApplied = false;

        if (deleted && member.moderatable) {
          try {
            await member.timeout(
              TIMEOUT_DURATION,
              "Automatic moderation: suspicious scam content"
            );
            timeoutApplied = true;
          } catch (error) {
            console.error("Scam timeout failed:", error.message);
          }
        }

        await sendSecurityLog(
          message.guild,
          "🚨 Anti-Scam Protection Triggered",
          `**Member:** ${message.author.tag}\n` +
          `**User ID:** ${message.author.id}\n` +
          `**Channel:** #${message.channel.name}\n` +
          `**Matched phrases:** ${scamResult.matchedPhrases?.join(", ") || "None"}\n` +
          `**Suspicious domains:** ${scamResult.matchedDomains?.join(", ") || "None"}\n` +
          `**Message deleted:** ${deleted ? "Yes" : "No"}\n` +
          `**Timeout applied:** ${timeoutApplied ? "10 minutes" : "No"}`
        );

        return;
      }

      // =====================================
      // 2. ANTI-SPAM CHECK
      // Keep the existing moderator exemption.
      // =====================================

      const isModerator =
        member.permissions.has(PermissionFlagsBits.Administrator) ||
        member.permissions.has(PermissionFlagsBits.ManageMessages);

      if (!isModerator) {
        const key = `${message.guild.id}:${message.author.id}`;
        const now = Date.now();

        let userData = spamTracker.get(key);

        if (!userData || now - userData.startedAt > SPAM_WINDOW) {
          userData = {
            startedAt: now,
            count: 0
          };
        }

        userData.count += 1;
        spamTracker.set(key, userData);

        if (userData.count >= SPAM_LIMIT) {
          console.log(`⚠️ Spam detected: ${message.author.tag}`);

          const deleted = await deleteMessage(message);
          let timeoutApplied = false;

          if (deleted && member.moderatable) {
            try {
              await member.timeout(
                TIMEOUT_DURATION,
                "Automatic moderation: message flooding"
              );
              timeoutApplied = true;
            } catch (error) {
              console.error("Spam timeout failed:", error.message);
            }
          }

          spamTracker.delete(key);

          await sendSecurityLog(
            message.guild,
            "⚠️ Anti-Spam Protection Triggered",
            `**Member:** ${message.author.tag}\n` +
            `**User ID:** ${message.author.id}\n` +
            `**Channel:** #${message.channel.name}\n` +
            `**Messages detected:** ${SPAM_LIMIT}\n` +
            `**Detection window:** ${SPAM_WINDOW / 1000} seconds\n` +
            `**Message deleted:** ${deleted ? "Yes" : "No"}\n` +
            `**Timeout applied:** ${timeoutApplied ? "10 minutes" : "No"}`
          );

          return;
        }
      }

      // =====================================
      // 3. INTRODUCTION HANDLER
      // =====================================

      const introductionChannelId =
        process.env.INTRODUCTIONS_CHANNEL_ID;

      if (
        introductionChannelId &&
        message.channel.id === introductionChannelId
      ) {
        await handleIntroduction(message);
      }

      // =====================================
      // 4. CLEANUP OLD TRACKER ENTRIES
      // =====================================

      if (spamTracker.size > 5000) {
        const now = Date.now();

        for (const [key, data] of spamTracker.entries()) {
          if (now - data.startedAt > SPAM_WINDOW) {
            spamTracker.delete(key);
          }
        }
      }

    } catch (error) {
      console.error("❌ Message Security Error:", error);
    }
  });
};

// =====================================
// INTRODUCTION HANDLER
// =====================================

async function handleIntroduction(message) {
  const content = message.content.trim();

  if (!content) return;

  if (content.length > 2000) {
    await message.reply({
      content: "❌ Your introduction must be 2,000 characters or fewer.",
      allowedMentions: { repliedUser: false }
    }).catch(() => {});

    return;
  }

  const guildId = message.guild.id;
  const userId = message.author.id;

  const introductionData = {
    username: message.author.username,
    "introductions.content": content,
    "introductions.channelId": message.channel.id,
    "introductions.messageId": message.id,
    "introductions.submittedAt": new Date(),
    "introductions.isSubmitted": true
  };

  try {
    let existingMember = await Member.findOne({
      guildId,
      userId
    });

    // Prevent a second introduction from overwriting the first.
    if (existingMember?.introductions?.isSubmitted) {
      await message.reply({
        content: "🐉 You've already submitted your introduction! Welcome to 8BittDRAGONS.",
        allowedMentions: { repliedUser: false }
      }).catch(() => {});

      return;
    }

    if (existingMember) {
      const result = await Member.updateOne(
        {
          _id: existingMember._id,
          "introductions.isSubmitted": { $ne: true }
        },
        { $set: introductionData },
        { runValidators: true }
      );

      if (result.modifiedCount === 0) {
        await message.reply({
          content: "🐉 You've already submitted your introduction. Welcome!",
          allowedMentions: { repliedUser: false }
        }).catch(() => {});

        return;
      }
    } else {
      // Create a member record if one does not exist yet.
      await Member.create({
        guildId,
        userId,
        username: message.author.username,
        accountCreatedAt: message.author.createdAt,
        joinedAt: message.member?.joinedAt || null,
        isMember: true,
        introductions: {
          content,
          channelId: message.channel.id,
          messageId: message.id,
          submittedAt: new Date(),
          isSubmitted: true
        }
      });
    }

    console.log(`🐉 Introduction saved: ${message.author.tag}`);

    // Add dragon reaction.
    await message.react("🐉").catch((error) => {
      console.error("Introduction reaction failed:", error.message);
    });

    // Welcome confirmation.
    await message.reply({
      content:
        `🐉 Welcome to **8BittDRAGONS**, ${message.author}!\n` +
        "Your introduction has been saved. Enjoy the community and have fun!",
      allowedMentions: {
        users: [message.author.id],
        repliedUser: false
      }
    }).catch((error) => {
      console.error("Introduction welcome reply failed:", error.message);
    });

  } catch (error) {
    // Handle a possible simultaneous duplicate submission.
    if (error.code === 11000) {
      await message.reply({
        content: "🐉 Your introduction is already registered. Welcome to the community!",
        allowedMentions: { repliedUser: false }
      }).catch(() => {});

      return;
    }

    console.error("❌ Introduction save failed:", error);
  }
}

// =====================================
// DELETE MESSAGE SAFELY
// =====================================

async function deleteMessage(message) {
  try {
    if (!message.deletable) return false;

    await message.delete();
    return true;

  } catch (error) {
    console.error("Message deletion failed:", error.message);
    return false;
  }
}

// =====================================
// SECURITY LOGGING
// =====================================

async function sendSecurityLog(guild, title, description) {
  const logChannelId = process.env.LOG_CHANNEL_ID;

  if (!logChannelId) {
    console.warn("⚠️ LOG_CHANNEL_ID is missing.");
    return;
  }

  try {
    const channel = await guild.channels.fetch(logChannelId);

    if (!channel || !channel.isTextBased()) {
      console.warn("⚠️ Security log channel not found.");
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0xE74C3C)
      .setTitle(title)
      .setDescription(description)
      .setFooter({
        text: "8BittDRAGONS Security System"
      })
      .setTimestamp();

    await channel.send({ embeds: [embed] });

  } catch (error) {
    console.error("Security logging failed:", error.message);
  }
}
