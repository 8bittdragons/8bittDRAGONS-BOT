
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");

const XP = require("../models/XP");
const DailyReward = require("../models/DailyReward");
const { updateDragonRank } = require("../utils/rankRoleManager");

const DAILY_XP = 50;
const COOLDOWN = 24 * 60 * 60 * 1000;

function calculateLevel(totalXP) {
  return Math.floor(Math.sqrt(totalXP / 100));
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("daily")
    .setDescription("Claim your daily 50 XP reward."),

  async execute(interaction) {
    await interaction.deferReply();

    try {
      const now = new Date();
      const cutoff = new Date(now.getTime() - COOLDOWN);

      let claim;

      try {
        claim = await DailyReward.findOneAndUpdate(
          {
            guildId: interaction.guildId,
            userId: interaction.user.id,
            $or: [
              { lastClaimAt: { $lte: cutoff } },
              { lastClaimAt: { $exists: false } }
            ]
          },
          {
            $set: {
              lastClaimAt: now
            },
            $setOnInsert: {
              guildId: interaction.guildId,
              userId: interaction.user.id
            }
          },
          {
            new: true,
            upsert: true,
            setDefaultsOnInsert: true
          }
        );
      } catch (error) {
        if (error.code === 11000) {
          const previousClaim = await DailyReward.findOne({
            guildId: interaction.guildId,
            userId: interaction.user.id
          });

          if (previousClaim) {
            const nextClaim = new Date(
              previousClaim.lastClaimAt.getTime() + COOLDOWN
            );

            const remaining = nextClaim.getTime() - now.getTime();

            const hours = Math.floor(remaining / 3600000);
            const minutes = Math.floor(
              (remaining % 3600000) / 60000
            );

            return interaction.editReply(
              `⏳ You already claimed your daily reward!\n` +
              `Come back in **${hours}h ${minutes}m**.`
            );
          }
        }

        throw error;
      }

      if (!claim) {
        return interaction.editReply(
          "❌ Your daily reward could not be claimed."
        );
      }

      const memberXP = await XP.findOneAndUpdate(
        {
          guildId: interaction.guildId,
          userId: interaction.user.id
        },
        {
          $inc: {
            xp: DAILY_XP
          },
          $set: {
            username: interaction.user.username
          },
          $setOnInsert: {
            level: 0,
            totalMessages: 0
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

      if (newLevel !== previousLevel) {
        memberXP.level = newLevel;
        await memberXP.save();
      }

      // Update Dragon roles after the daily XP reward.
      const member = await interaction.guild.members.fetch(
        interaction.user.id
      );

      await updateDragonRank(member, newLevel);

      const embed = new EmbedBuilder()
        .setColor(0x18C48F)
        .setTitle("🎁 DAILY REWARD CLAIMED!")
        .setDescription(
          `Congratulations ${interaction.user}!\n\n` +
          `⭐ Daily reward: **+${DAILY_XP} XP**\n` +
          `🏆 Total XP: **${memberXP.xp}**\n` +
          `🐉 Current Level: **${newLevel}**\n\n` +
          "Come back tomorrow for another reward!"
        )
        .setThumbnail(interaction.user.displayAvatarURL())
        .setFooter({
          text: "8BittDRAGONS • Daily Rewards"
        })
        .setTimestamp();

      await interaction.editReply({
        embeds: [embed]
      });

    } catch (error) {
      console.error("Daily reward error:", error);

      await interaction.editReply(
        "❌ Something went wrong while claiming your daily reward."
      );
    }
  }
};
