
"use strict";

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const { logModeration } = require("../utils/logger");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("clear")
    .setDescription("Delete multiple messages from this channel")
    .addIntegerOption(option =>
      option
        .setName("amount")
        .setDescription("Number of messages to delete (1–100)")
        .setMinValue(1)
        .setMaxValue(100)
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName("reason")
        .setDescription("Reason for clearing messages")
        .setMaxLength(500)
        .setRequired(false)
    )
    .setDefaultMemberPermissions(
      PermissionFlagsBits.ManageMessages
    ),

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    try {
      const amount = interaction.options.getInteger("amount");
      const reason =
        interaction.options.getString("reason") ||
        "No reason provided";

      const channel = interaction.channel;

      if (
        !channel ||
        !channel.isTextBased() ||
        !channel.messages ||
        !channel.bulkDelete
      ) {
        return interaction.editReply(
          "❌ This command can only be used in a supported text channel."
        );
      }

      // Check moderator permissions.
      const moderatorPermissions = channel.permissionsFor(
        interaction.member
      );

      if (
        !moderatorPermissions?.has(
          PermissionFlagsBits.ManageMessages
        )
      ) {
        return interaction.editReply(
          "❌ You need Manage Messages permission in this channel."
        );
      }

      // Check bot permissions.
      const botMember = await interaction.guild.members.fetchMe();
      const botPermissions = channel.permissionsFor(botMember);

      const requiredPermissions = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageMessages
      ];

      if (!botPermissions?.has(requiredPermissions)) {
        return interaction.editReply(
          "❌ I need View Channel, Read Message History, and Manage Messages permissions in this channel."
        );
      }

      // Delete messages.
      // Discord does not allow bulk deletion of messages
      // older than 14 days.
      const deleted = await channel.bulkDelete(amount, true);

      if (deleted.size === 0) {
        return interaction.editReply(
          "⚠️ No messages could be deleted. Messages may be older than 14 days."
        );
      }

      // Centralized moderation logging.
      const logSuccess = await logModeration(
        interaction.guild,
        {
          title: "🧹 Messages Cleared",
          color: "#18C48F",
          fields: [
            {
              name: "Moderator",
              value: `${interaction.user.tag} (${interaction.user.id})`
            },
            {
              name: "Channel",
              value: `${channel} (${channel.id})`
            },
            {
              name: "Messages Deleted",
              value: String(deleted.size),
              inline: true
            },
            {
              name: "Requested Amount",
              value: String(amount),
              inline: true
            },
            {
              name: "Reason",
              value: reason
            }
          ]
        }
      );

      return interaction.editReply([
        `✅ Successfully deleted **${deleted.size}** messages from ${channel}.`,
        logSuccess
          ? "✅ Moderation log sent."
          : "⚠️ Messages were deleted, but the moderation log could not be sent."
      ].join("\n"));

    } catch (error) {
      console.error("Clear command error:", error);

      return interaction.editReply(
        "❌ Clear failed. Check the bot terminal and channel permissions."
      );
    }
  }
};
