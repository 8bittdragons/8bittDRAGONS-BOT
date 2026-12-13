
"use strict";

const { Events } = require("discord.js");

const XP = require("../models/XP");
const {
  updateDragonRank
} = require("../utils/rankRoleManager");

// In-memory XP cooldown.
const cooldowns = new Map();

const COOLDOWN_MS = 60 * 1000;

// Level formula: floor(sqrt(total XP / 100)).
function calculateLevel(totalXP) {
  return Math.floor(Math.sqrt(totalXP / 100));
}

module.exports = (client) => {
  client.on(Events.MessageCreate, async (message) => {
    try {
      // Ignore DMs and bots.
      if (!message.guild || message.author.bot) return;

      const content = message.content.trim();

      if (!content || content.length < 3) return;

      const cooldownKey =
        `${message.guild.id}:${message.author.id}`;

      const now = Date.now();

      const lastMessage = cooldowns.get(cooldownKey) || 0;

      if (now - lastMessage < COOLDOWN_MS) return;

      cooldowns.set(cooldownKey, now);

      // Random XP between 15 and 25.
      const earnedXP = Math.floor(Math.random() * 11) + 15;

      // Save XP in MongoDB.
      const memberXP = await XP.findOneAndUpdate(
        {
          guildId: message.guild.id,
          userId: message.author.id
        },
        {
          $inc: {
            xp: earnedXP,
            totalMessages: 1
          },
          $set: {
            username: message.author.username,
            lastMessageAt: new Date()
          },
          $setOnInsert: {
            level: 0
          }
        },
        {
          new: true,
          upsert: true,
          setDefaultsOnInsert: true
        }
      );

      const previousLevel = memberXP.level || 0;
      const newLevel = calculateLevel(memberXP.xp);

      // Update level when it changes.
      if (newLevel !== previousLevel) {
        memberXP.level = newLevel;
        await memberXP.save();

        // Announce level-up.
        if (newLevel > previousLevel) {
          await message.channel.send({
            content:
              `🎉 Congratulations ${message.author}!\n` +
              `🐉 You reached **Dragon Level ${newLevel}**!\n` +
              `✨ Total XP: **${memberXP.xp}**`,
            allowedMentions: {
              users: [message.author.id]
            }
          });
        }
      }

      // Update automatic Dragon rank roles.
      const member = await message.guild.members.fetch(
        message.author.id
      );

      await updateDragonRank(member, newLevel);

      // Clean expired cooldown entries occasionally.
      if (cooldowns.size > 5000) {
        for (const [key, timestamp] of cooldowns) {
          if (now - timestamp >= COOLDOWN_MS) {
            cooldowns.delete(key);
          }
        }
      }

    } catch (error) {
      console.error("XP message event error:", error);
    }
  });
};

module.exports.calculateLevel = calculateLevel;
