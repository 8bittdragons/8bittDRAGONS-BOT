
"use strict";

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const Member = require("../models/Member");
const { logModeration } = require("../utils/logger");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("unban")
    .setDescription("Remove a user's ban from the server")
    .addStringOption(option =>
      option
        .setName("userid")
        .setDescription("Discord ID of the banned user")
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName("reason")
        .setDescription("Reason for unbanning")
        .setRequired(true)
        .setMaxLength(500)
    )
    .setDefaultMemberPermissions(
      PermissionFlagsBits.BanMembers
    ),

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    try {
      const guild = interaction.guild;

      const userId = interaction.options
        .getString("userid")
        .trim();

      const reason = interaction.options.getString("reason");

      if (!/^\d{17,20}$/.test(userId)) {
        return interaction.editReply(
          "❌ Please enter a valid Discord user ID."
        );
      }

      // Check whether user is currently banned.
      const ban = await guild.bans
        .fetch(userId)
        .catch(() => null);

      if (!ban) {
        return interaction.editReply(
          "❌ This user is not currently banned."
        );
      }

      // Remove ban from Discord first.
      await guild.members.unban(userId, reason);

      // Update MongoDB history.
      let historyUpdated = false;

      try {
        const memberRecord = await Member.findOne({
          guildId: guild.id,
          userId
        });

        if (memberRecord?.bans?.length) {
          const activeBan = [...memberRecord.bans]
            .reverse()
            .find(record => !record.unbannedAt);

          if (activeBan) {
            activeBan.unbannedAt = new Date();
            activeBan.unbannedBy = interaction.user.id;
            activeBan.unbanReason = reason;

            await memberRecord.save();
            historyUpdated = true;
          }
        }
      } catch (dbError) {
        console.error("Unban history update failed:", dbError);
      }

      // Centralized moderation logging.
      const logSuccess = await logModeration(guild, {
        title: "✅ Member Unbanned",
        color: "#2ECC71",
        fields: [
          {
            name: "User",
            value: `${ban.user.tag} (${userId})`
          },
          {
            name: "Moderator",
            value: `${interaction.user.tag} (${interaction.user.id})`
          },
          {
            name: "Reason",
            value: reason
          },
          {
            name: "MongoDB History",
            value: historyUpdated ? "Updated" : "Not updated",
            inline: true
          }
        ]
      });

      return interaction.editReply([
        `✅ **${ban.user.tag}** has been unbanned successfully.`,
        `📋 Reason: ${reason}`,
        historyUpdated
          ? "✅ MongoDB ban history updated."
          : "⚠️ User was unbanned, but MongoDB history was not updated.",
        logSuccess
          ? "✅ Moderation log sent."
          : "⚠️ Moderation log could not be sent.",
        "They can now rejoin using a valid server invite."
      ].join("\n"));

    } catch (error) {
      console.error("Unban command error:", error);

      return interaction.editReply(
        "❌ Unban failed. Check the bot terminal and Discord permissions."
      );
    }
  }
};
