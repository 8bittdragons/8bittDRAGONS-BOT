
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const Member = require("../models/Member");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("warnings")
    .setDescription("View a member's warning history")
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("Member whose warnings you want to view")
        .setRequired(true)
    )
    .setDefaultMemberPermissions(
      PermissionFlagsBits.ModerateMembers
    ),

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    try {
      const target = interaction.options.getUser("member");

      const record = await Member.findOne({
        guildId: interaction.guild.id,
        userId: target.id
      });

      if (!record || !record.warnings?.length) {
        return interaction.editReply(
          `✅ **${target.tag}** has no recorded warnings.`
        );
      }

      const warnings = [...record.warnings].reverse();

      const warningFields = warnings
        .slice(0, 10)
        .map((warning, index) => ({
          name: `Warning #${record.warnings.length - index}`,
          value:
            `**Reason:** ${warning.reason}\n` +
            `**Moderator:** ${warning.moderatorTag}\n` +
            `**Date:** <t:${Math.floor(
              new Date(warning.warnedAt).getTime() / 1000
            )}:F>`,
          inline: false
        }));

      const embed = new EmbedBuilder()
        .setColor("#E67E22")
        .setTitle("📋 Member Warning History")
        .setThumbnail(target.displayAvatarURL())
        .setDescription(
          `**Member:** ${target.tag}\n` +
          `**User ID:** ${target.id}\n` +
          `**Total Warnings:** ${record.warnings.length}`
        )
        .addFields(warningFields)
        .setFooter({
          text: warnings.length > 10
            ? "Showing the 10 most recent warnings"
            : "8BittDRAGONS Moderation"
        })
        .setTimestamp();

      return interaction.editReply({
        embeds: [embed]
      });

    } catch (error) {
      console.error("Warnings command error:", error);

      return interaction.editReply(
        "❌ Could not retrieve warning history. Check MongoDB connection."
      );
    }
  }
};
