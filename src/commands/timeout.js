
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const Member = require("../models/Member");
const { logModeration } = require("../utils/logger");

// Available timeout durations
const durations = [
  { name: "10 Minutes", value: 10 },
  { name: "1 Hour", value: 60 },
  { name: "1 Day", value: 1440 },
  { name: "7 Days", value: 10080 },
  { name: "28 Days", value: 40320 }
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Temporarily timeout a server member")
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("Member to timeout")
        .setRequired(true)
    )
    .addIntegerOption(option =>
      option
        .setName("duration")
        .setDescription("How long should the timeout last?")
        .setRequired(true)
        .addChoices(...durations)
    )
    .addStringOption(option =>
      option
        .setName("reason")
        .setDescription("Reason for the timeout")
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

    let timeoutApplied = false;

    try {
      const target = interaction.options.getUser("member");
      const durationMinutes =
        interaction.options.getInteger("duration");
      const reason = interaction.options.getString("reason");

      const guild = interaction.guild;

      // =====================================
      // 1. BASIC VALIDATION
      // =====================================

      if (
        target.id === interaction.user.id ||
        target.id === interaction.client.user.id
      ) {
        return interaction.editReply(
          "❌ You cannot timeout yourself or the bot."
        );
      }

      if (target.id === guild.ownerId) {
        return interaction.editReply(
          "❌ The server owner cannot be timed out."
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

      // =====================================
      // 2. MODERATOR HIERARCHY CHECK
      // =====================================

      const moderator = await guild.members.fetch(
        interaction.user.id
      );

      if (
        interaction.user.id !== guild.ownerId &&
        member.roles.highest.position >=
          moderator.roles.highest.position
      ) {
        return interaction.editReply(
          "❌ You cannot timeout someone with an equal or higher role."
        );
      }

      // =====================================
      // 3. BOT PERMISSION CHECK
      // =====================================

      if (!member.moderatable) {
        return interaction.editReply(
          "❌ I cannot timeout this member. Check my role hierarchy and Moderate Members permission."
        );
      }

      // =====================================
      // 4. CALCULATE TIMEOUT
      // =====================================

      const durationMs = durationMinutes * 60 * 1000;
      const expiresAt = new Date(Date.now() + durationMs);

      const durationLabel = durations.find(
        item => item.value === durationMinutes
      )?.name || `${durationMinutes} minutes`;

      // =====================================
      // 5. APPLY DISCORD TIMEOUT
      // =====================================

      await member.timeout(durationMs, reason);

      timeoutApplied = true;

      console.log(
        `🔇 Timeout applied to ${target.tag} for ${durationLabel}`
      );

      // =====================================
      // 6. SAVE TIMEOUT HISTORY
      // =====================================

      let updatedMember;

      try {
        updatedMember = await Member.findOneAndUpdate(
          {
            guildId: guild.id,
            userId: target.id
          },
          {
            $set: {
              username: target.username,
              isMember: true
            },
            $setOnInsert: {
              guildId: guild.id,
              userId: target.id,
              accountCreatedAt: target.createdAt,
              joinedAt: member.joinedAt
            },
            $push: {
              timeouts: {
                reason,
                moderatorId: interaction.user.id,
                moderatorTag: interaction.user.tag,
                durationMinutes,
                expiresAt,
                createdAt: new Date()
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

        console.log("✅ Timeout history saved in MongoDB");

      } catch (dbError) {
        console.error(
          "❌ Timeout applied, but MongoDB history failed:",
          dbError
        );
      }

      // =====================================
      // 7. CENTRALIZED MODERATION LOG
      // =====================================

      const logSent = await logModeration(guild, {
        title: "🔇 Member Timed Out",
        color: "#E67E22",
        fields: [
          {
            name: "👤 Member",
            value: `${target.tag} (${target.id})`
          },
          {
            name: "🛡️ Moderator",
            value: `${interaction.user.tag} (${interaction.user.id})`
          },
          {
            name: "⏱️ Duration",
            value: durationLabel,
            inline: true
          },
          {
            name: "📊 Total Recorded Timeouts",
            value: String(updatedMember?.timeouts?.length ?? "Not saved"),
            inline: true
          },
          {
            name: "📋 Reason",
            value: reason
          },
          {
            name: "🕒 Expires",
            value: `<t:${Math.floor(expiresAt.getTime() / 1000)}:F>`
          }
        ]
      });

      if (!logSent) {
        console.warn(
          "⚠️ Timeout applied, but moderation log could not be sent."
        );
      }

      // =====================================
      // 8. NOTIFY MEMBER THROUGH DM
      // =====================================

      await target.send({
        embeds: [
          new EmbedBuilder()
            .setColor("#E67E22")
            .setTitle("🔇 You have been timed out")
            .setDescription(
              `You have received a timeout in **${guild.name}**.`
            )
            .addFields(
              {
                name: "Duration",
                value: durationLabel
              },
              {
                name: "Reason",
                value: reason
              },
              {
                name: "Expires",
                value: `<t:${Math.floor(expiresAt.getTime() / 1000)}:F>`
              }
            )
            .setFooter({
              text: "8BittDRAGONS Moderation"
            })
            .setTimestamp()
        ]
      }).catch(() => null);

      // =====================================
      // 9. MODERATOR CONFIRMATION
      // =====================================

      return interaction.editReply(
        `✅ **${target.tag}** has been timed out.\n\n` +
        `⏱️ Duration: **${durationLabel}**\n` +
        `📋 Reason: ${reason}\n` +
        `${updatedMember ? "💾 Timeout saved in MongoDB." : "⚠️ Timeout history could not be saved in MongoDB."}\n` +
        `${logSent ? "📊 Moderation log sent." : "⚠️ Moderation log could not be sent."}`
      );

    } catch (error) {
      console.error("Timeout command error:", error);

      return interaction.editReply(
        timeoutApplied
          ? "⚠️ The Discord timeout was applied, but another operation failed. Check MongoDB and server logs before retrying."
          : "❌ Timeout failed. Check the bot terminal for details."
      ).catch(() => {});
    }
  }
};
