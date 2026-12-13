
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");

const XP = require("../models/XP");

function createProgressBar(current, required, size = 15) {
  const progress = required > 0
    ? Math.min(current / required, 1)
    : 0;

  const filled = Math.round(progress * size);

  return "🟩".repeat(filled) + "⬛".repeat(size - filled);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("rank")
    .setDescription("Check your XP, level and server rank.")
    .addUserOption(option =>
      option
        .setName("user")
        .setDescription("Check another member's rank")
        .setRequired(false)
    ),

  async execute(interaction) {
    try {
      await interaction.deferReply();

      const targetUser =
        interaction.options.getUser("user") || interaction.user;

      if (targetUser.bot) {
        return interaction.editReply({
          content: "🤖 Bots do not have XP ranks."
        });
      }

      const memberXP = await XP.findOne({
        guildId: interaction.guild.id,
        userId: targetUser.id
      });

      if (!memberXP) {
        return interaction.editReply({
          content: `🐉 **${targetUser.username}** has not earned any XP yet.`
        });
      }

      const totalXP = memberXP.xp || 0;
      const level = Math.floor(Math.sqrt(totalXP / 100));

      const currentLevelXP = level * level * 100;
      const nextLevelXP = (level + 1) * (level + 1) * 100;

      const progressXP = totalXP - currentLevelXP;
      const requiredXP = nextLevelXP - currentLevelXP;

      const rank = await XP.countDocuments({
        guildId: interaction.guild.id,
        xp: { $gt: totalXP }
      }) + 1;

      const progressBar = createProgressBar(
        progressXP,
        requiredXP
      );

      const embed = new EmbedBuilder()
        .setColor(0x18C48F)
        .setAuthor({
          name: `${targetUser.username}'s Dragon Rank`,
          iconURL: targetUser.displayAvatarURL()
        })
        .setThumbnail(targetUser.displayAvatarURL({
          size: 256
        }))
        .setDescription(
          `## 🐉 Level ${level}\n` +
          `**Server Rank:** #${rank}\n\n` +
          `${progressBar}\n` +
          `**${progressXP} / ${requiredXP} XP** to Level ${level + 1}`
        )
        .addFields(
          {
            name: "⭐ Total XP",
            value: `**${totalXP.toLocaleString()} XP**`,
            inline: true
          },
          {
            name: "💬 Messages",
            value: `**${memberXP.totalMessages.toLocaleString()}**`,
            inline: true
          },
          {
            name: "🏆 Current Level",
            value: `**${level}**`,
            inline: true
          }
        )
        .setFooter({
          text: "8BittDRAGONS • Keep chatting and earn XP!"
        })
        .setTimestamp();

      return interaction.editReply({
        embeds: [embed]
      });

    } catch (error) {
      console.error("Rank command error:", error);

      return interaction.editReply({
        content: "❌ Something went wrong while fetching the rank."
      }).catch(() => {});
    }
  }
};
