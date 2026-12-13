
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
    .setName("ban")
    .setDescription("Permanently ban a user from the server")
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("User you want to ban")
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName("reason")
        .setDescription("Reason for the ban")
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

    const guild = interaction.guild;
    const target = interaction.options.getUser("member");
    const reason = interaction.options.getString("reason");

    try {
      // Prevent banning yourself or the bot.
      if (
        target.id === interaction.user.id ||
        target.id === interaction.client.user.id
      ) {
        return interaction.editReply(
          "❌ You cannot ban yourself or the bot."
        );
      }

      // Prevent banning the server owner.
      if (target.id === guild.ownerId) {
        return interaction.editReply(
          "❌ You cannot ban the server owner."
        );
      }

      // Check existing ban.
      const existingBan = await guild.bans
        .fetch(target.id)
        .catch(() => null);

      if (existingBan) {
        return interaction.editReply(
          "❌ This user is already banned."
        );
      }

      // User may be outside the server.
      const member = await guild.members
        .fetch(target.id)
        .catch(() => null);

      // Check moderator hierarchy when target is in server.
      if (member) {
        const moderator = await guild.members.fetch(
          interaction.user.id
        );

        if (
          interaction.user.id !== guild.ownerId &&
          member.roles.highest.position >=
            moderator.roles.highest.position
        ) {
          return interaction.editReply(
            "❌ You cannot ban someone with an equal or higher role."
          );
        }

        if (!member.bannable) {
          return interaction.editReply(
            "❌ I cannot ban this member. Check my Ban Members permission and role hierarchy."
          );
        }
      }

      // Notify user before banning. DM failure is harmless.
      await target.send({
        embeds: [
          new EmbedBuilder()
            .setColor("#E74C3C")
            .setTitle("🔨 You have been banned")
            .setDescription(
              `You have been banned from **${guild.name}**.`
            )
            .addFields({
              name: "Reason",
              value: reason
            })
            .setTimestamp()
        ]
      }).catch(() => null);

      // Perform actual Discord ban first.
      await guild.members.ban(target.id, {
        reason: `${reason} | Moderator: ${interaction.user.tag}`
      });

      // Save MongoDB history after successful ban.
      let databaseUpdated = false;
      let totalBans = "History unavailable";

      try {
        const updatedMember = await Member.findOneAndUpdate(
          {
            guildId: guild.id,
            userId: target.id
          },
          {
            $set: {
              username: target.username,
              isMember: false,
              leftAt: new Date()
            },
            $setOnInsert: {
              accountCreatedAt: target.createdAt,
              joinedAt: member?.joinedAt || null
            },
            $push: {
              bans: {
                reason,
                moderatorId: interaction.user.id,
                moderatorTag: interaction.user.tag,
                bannedAt: new Date()
              }
            }
          },
          {
            upsert: true,
            new: true,
            runValidators: true,
            setDefaultsOnInsert: true
          }
        );

        databaseUpdated = true;
        totalBans = String(updatedMember.bans.length);

      } catch (dbError) {
        console.error("Ban history save failed:", dbError);
      }

      // Centralized moderation logging.
      // This runs even if MongoDB history saving fails.
      const logSuccess = await logModeration(guild, {
        title: "🔨 Member Banned",
        color: "#E74C3C",
        fields: [
          {
            name: "User",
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
            name: "Total Bans",
            value: totalBans,
            inline: true
          },
          {
            name: "MongoDB History",
            value: databaseUpdated ? "Saved" : "Not saved",
            inline: true
          }
        ]
      });

      // Moderator confirmation.
      return interaction.editReply([
        `✅ **${target.tag}** has been banned successfully.`,
        `📋 Reason: ${reason}`,
        databaseUpdated
          ? "✅ Ban history saved in MongoDB."
          : "⚠️ Ban succeeded, but MongoDB history could not be saved.",
        logSuccess
          ? "✅ Moderation log sent."
          : "⚠️ Moderation log could not be sent."
      ].join("\n"));

    } catch (error) {
      console.error("Ban command error:", error);

      return interaction.editReply(
        "❌ Ban failed. Check the bot terminal and Discord permissions."
      );
    }
  }
};
