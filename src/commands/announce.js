
"use strict";

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const {
  sendCommunityAnnouncement
} = require("../utils/communityAnnouncer");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("announce")
    .setDescription("Publish an announcement in community-updates")
    .setDefaultMemberPermissions(
      PermissionFlagsBits.Administrator
    )
    .addStringOption(option =>
      option
        .setName("title")
        .setDescription("Announcement title")
        .setRequired(true)
        .setMaxLength(256)
    )
    .addStringOption(option =>
      option
        .setName("message")
        .setDescription("Announcement message")
        .setRequired(true)
        .setMaxLength(4000)
    ),

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    try {
      if (!interaction.guild) {
        return interaction.editReply(
          "❌ This command can only be used inside the server."
        );
      }

      if (
        !interaction.memberPermissions?.has(
          PermissionFlagsBits.Administrator
        )
      ) {
        return interaction.editReply(
          "❌ Only administrators can publish announcements."
        );
      }

      const title = interaction.options.getString("title");
      const description = interaction.options.getString("message");

      await sendCommunityAnnouncement(interaction.guild, {
        title,
        description
      });

      return interaction.editReply(
        "✅ Your announcement was successfully published in #community-updates!"
      );

    } catch (error) {
      console.error("/announce error:", error);

      return interaction.editReply(
        "❌ Announcement failed. Check the channel ID and bot permissions."
      );
    }
  }
};
