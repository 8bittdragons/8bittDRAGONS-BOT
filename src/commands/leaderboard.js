
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");

const XP = require("../models/XP");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("Show the top 10 XP members of 8BittDRAGONS."),

  async execute(interaction) {
    try {
      await interaction.deferReply();

      const members = await XP.find({
        guildId: interaction.guildId
      })
        .sort({ xp: -1, level: -1 })
        .limit(10)
        .lean();

      if (!members.length) {
        return interaction.editReply(
          "🐉 No XP rankings yet. Start chatting to earn XP!"
        );
      }

      const medals = ["🥇", "🥈", "🥉"];

      const leaderboard = members.map((member, index) => {
        const medal = medals[index] || `**${index + 1}.**`;

        return (
          `${medal} <@${member.userId}>\n` +
          `   Level: **${member.level}** • XP: **${member.xp}**`
        );
      });

      const embed = new EmbedBuilder()
        .setColor(0x18C48F)
        .setTitle("🐉 8BITTDRAGONS LEADERBOARD")
        .setDescription(leaderboard.join("\n\n"))
        .setFooter({
          text: "Keep chatting, earning XP and climbing the ranks!"
        })
        .setTimestamp();

      await interaction.editReply({
        embeds: [embed]
      });

    } catch (error) {
      console.error("Leaderboard command error:", error);

      const reply = {
        content: "❌ Could not load the XP leaderboard. Please try again."
      };

      if (interaction.deferred || interaction.replied) {
        await interaction.editReply(reply);
      } else {
        await interaction.reply({
          ...reply,
          ephemeral: true
        });
      }
    }
  }
};
