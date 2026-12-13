
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const Member = require("../models/Member");
const { logModeration } = require("../utils/logger");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("untimeout")
    .setDescription("Remove a member's active timeout")
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("Member whose timeout should be removed")
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName("reason")
        .setDescription("Reason for removing the timeout")
        .setRequired(true)
        .setMaxLength(500)
    )
    .setDefaultMemberPermissions(
      PermissionFlagsBits.ModerateMembers
    ),

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    const target = interaction.options.getUser("member");
    const reason = interaction.options.getString("reason");
    const guild = interaction.guild;

    try {
      if (target.id === interaction.user.id) {
        return interaction.editReply(
          "❌ You cannot remove your own timeout using this command."
        );
      }

      const member = await guild.members
        .fetch(target.id)
        .catch(() => null);

      if (!member) {
        return interaction.editReply(
          "❌ This member is not in the server."
        );
      }

      const moderator = await guild.members.fetch(
        interaction.user.id
      );

      if (
        interaction.user.id !== guild.ownerId &&
        member.roles.highest.position >=
        moderator.roles.highest.position
      ) {
        return interaction.editReply(
          "❌ You cannot manage a member with an equal or higher role."
        );
      }

      if (!member.isCommunicationDisabled()) {
        return interaction.editReply(
          "ℹ️ This member does not currently have an active timeout."
        );
      }

      if (!member.moderatable) {
        return interaction.editReply(
          "❌ I cannot manage this member. Check my role hierarchy and permissions."
        );
      }

      // 1. Remove Discord timeout
      await member.timeout(null, reason);

      // 2. Update MongoDB timeout history
      let databaseUpdated = false;

      try {
        const record = await Member.findOne({
          guildId: guild.id,
          userId: target.id
        });

        if (record) {
          const activeTimeout = [...(record.timeouts || [])]
            .reverse()
            .find(timeout => {
              return (
                !timeout.removedAt &&
                (!timeout.expiresAt ||
                  new Date(timeout.expiresAt) > new Date())
              );
            });

          if (activeTimeout) {
            activeTimeout.removedAt = new Date();
            activeTimeout.removedBy = interaction.user.id;
            activeTimeout.removalReason = reason;

            await record.save();
            databaseUpdated = true;
          }
        }
      } catch (dbError) {
        console.error(
          "Untimeout database update failed:",
          dbError
        );
      }

      // 3. Centralized moderation log
      const logSuccess = await logModeration(guild, {
        title: "🔊 Member Timeout Removed",
        color: "#18C48F",
        fields: [
          {
            name: "Member",
            value: `${target.tag} (${target.id})`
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
            value: databaseUpdated ? "Updated" : "Not updated",
            inline: true
          }
        ]
      });

      // 4. Notify member
      await target.send({
        embeds: [
          new EmbedBuilder()
            .setColor("#18C48F")
            .setTitle("🔊 Your timeout has been removed")
            .setDescription(
              `Your timeout in **${guild.name}** has been removed by a moderator.`
            )
            .addFields({
              name: "Reason",
              value: reason
            })
            .setTimestamp()
        ]
      }).catch(() => null);

      // 5. Moderator confirmation
      return interaction.editReply(
        [
          `✅ Timeout successfully removed for **${target.tag}**.`,
          databaseUpdated
            ? "✅ MongoDB history updated."
            : "⚠️ MongoDB history could not be updated.",
          logSuccess
            ? "✅ Moderation log sent."
            : "⚠️ Moderation log could not be sent."
        ].join("\n")
      );

    } catch (error) {
      console.error("Untimeout command error:", error);

      return interaction.editReply(
        "❌ Could not remove the timeout. Check the bot terminal and permissions."
      );
    }
  }
};
