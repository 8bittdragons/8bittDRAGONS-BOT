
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
    .setName("kick")
    .setDescription("Remove a member from 8BittDRAGONS")
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("Member you want to kick")
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName("reason")
        .setDescription("Reason for kicking")
        .setRequired(true)
        .setMaxLength(500)
    )
    .setDefaultMemberPermissions(
      PermissionFlagsBits.KickMembers
    ),

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    const target = interaction.options.getUser("member");
    const reason = interaction.options.getString("reason");
    const guild = interaction.guild;

    try {
      if (
        target.id === interaction.user.id ||
        target.id === interaction.client.user.id
      ) {
        return interaction.editReply(
          "❌ You cannot kick yourself or the bot."
        );
      }

      if (target.id === guild.ownerId) {
        return interaction.editReply(
          "❌ You cannot kick the server owner."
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
          "❌ You cannot kick someone with an equal or higher role."
        );
      }

      if (!member.kickable) {
        return interaction.editReply(
          "❌ I cannot kick this member. Check my Kick Members permission and role hierarchy."
        );
      }

      // Notify member before kick (DM failure is harmless)
      await target.send({
        embeds: [
          new EmbedBuilder()
            .setColor("#E74C3C")
            .setTitle("👢 You have been kicked")
            .setDescription(
              `You have been removed from **${guild.name}**.`
            )
            .addFields({
              name: "Reason",
              value: reason
            })
            .setTimestamp()
        ]
      }).catch(() => null);

      // Perform Discord kick first
      await member.kick(reason);

      // Save history only after successful kick
      let updatedMember = null;
      let databaseUpdated = false;

      try {
        updatedMember = await Member.findOneAndUpdate(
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
              joinedAt: member.joinedAt
            },
            $push: {
              kicks: {
                reason,
                moderatorId: interaction.user.id,
                moderatorTag: interaction.user.tag,
                kickedAt: new Date()
              }
            }
          },
          {
            new: true,
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true
          }
        );

        databaseUpdated = true;
      } catch (dbError) {
        console.error("Kick history database error:", dbError);
      }

      // Centralized moderation log
      const logSuccess = await logModeration(guild, {
        title: "👢 Member Kicked",
        color: "#E74C3C",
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
            name: "Total Kicks",
            value: databaseUpdated
              ? String(updatedMember.kicks.length)
              : "History unavailable",
            inline: true
          },
          {
            name: "Reason",
            value: reason
          },
          {
            name: "MongoDB History",
            value: databaseUpdated ? "Saved" : "Not saved",
            inline: true
          }
        ]
      });

      return interaction.editReply(
        [
          `✅ **${target.tag}** has been kicked successfully.`,
          `📋 Reason: ${reason}`,
          databaseUpdated
            ? "✅ Kick history saved in MongoDB."
            : "⚠️ Kick succeeded, but MongoDB history could not be saved.",
          logSuccess
            ? "✅ Moderation log sent."
            : "⚠️ Moderation log could not be sent."
        ].join("\n")
      );

    } catch (error) {
      console.error("Kick command error:", error);

      return interaction.editReply(
        "❌ Kick failed. Check the bot terminal for details."
      );
    }
  }
};
