
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");

const XP = require("../models/XP");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("profile")
    .setDescription("View your or another member's Dragon profile.")
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("Member whose profile you want to view.")
        .setRequired(false)
    ),

  async execute(interaction) {
    try {
      await interaction.deferReply();

      const user =
        interaction.options.getUser("member") || interaction.user;

      const memberData = await XP.findOne({
        guildId: interaction.guildId,
        userId: user.id
      }).lean();

      if (!memberData) {
        return interaction.editReply(
          `${user.username} hasn't earned any XP yet. Start chatting to build a Dragon profile!`
        );
      }

      const rank = await XP.countDocuments({
        guildId: interaction.guildId,
        $or: [
          { xp: { $gt: memberData.xp } },
          {
            xp: memberData.xp,
            level: { $gt: memberData.level }
          }
        ]
      }) + 1;

      const currentLevel = memberData.level || 0;
      const currentXP = memberData.xp || 0;
      const nextLevelXP = 100 * Math.pow(currentLevel + 1, 2);
      const previousLevelXP = 100 * Math.pow(currentLevel, 2);

      const progress = Math.max(
        0,
        Math.min(
          100,
          Math.floor(
            ((currentXP - previousLevelXP) /
              (nextLevelXP - previousLevelXP)) * 100
          )
        )
      );

      const filled = Math.floor(progress / 10);
      const progressBar = "🟩".repeat(filled) +
        "⬜".repeat(10 - filled);

      const embed = new EmbedBuilder()
        .setColor(0x18C48F)
        .setAuthor({
          name: `${user.username}'s Dragon Profile`,
          iconURL: user.displayAvatarURL()
        })
        .setThumbnail(user.displayAvatarURL({ size: 256 }))
        .addFields(
          {
            name: "🏆 Level",
            value: `**${currentLevel}**`,
            inline: true
          },
          {
            name: "⭐ Total XP",
            value: `**${currentXP}**`,
            inline: true
          },
          {
            name: "🥇 Server Rank",
            value: `**#${rank}**`,
            inline: true
          },
          {
            name: "💬 Total Messages",
            value: `**${memberData.totalMessages || 0}**`,
            inline: true
          },
          {
            name: "📈 Level Progress",
            value:
              `${progressBar}\n` +
              `**${progress}%** • ${currentXP} / ${nextLevelXP} XP`,
            inline: false
          }
        )
        .setFooter({
          text: "🐉 8BittDRAGONS • Keep growing your Dragon power!"
        })
        .setTimestamp();

      await interaction.editReply({
        embeds: [embed]
      });

    } catch (error) {
      console.error("Profile command error:", error);

      await interaction.editReply(
        "❌ Could not load this member's profile."
      );
    }
  }
};
