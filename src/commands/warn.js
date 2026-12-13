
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
    .setName("warn")
    .setDescription("Warn a member of 8BittDRAGONS")
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("Member you want to warn")
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName("reason")
        .setDescription("Reason for the warning")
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

    try {
      const target = interaction.options.getUser("member");
      const reason = interaction.options.getString("reason");
      const guild = interaction.guild;

      // =====================================
      // 1. BASIC VALIDATION
      // =====================================

      if (target.id === interaction.user.id) {
        return interaction.editReply(
          "❌ You cannot warn yourself."
        );
      }

      if (target.id === interaction.client.user.id) {
        return interaction.editReply(
          "❌ You cannot warn the bot."
        );
      }

      const member = await guild.members
        .fetch(target.id)
        .catch(() => null);

      if (!member) {
        return interaction.editReply(
          "❌ That member is not in this server."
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
          "❌ You cannot warn someone with an equal or higher role."
        );
      }

      // =====================================
      // 3. SAVE WARNING IN MONGODB
      // =====================================

      const updatedMember = await Member.findOneAndUpdate(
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
            warnings: {
              reason,
              moderatorId: interaction.user.id,
              moderatorTag: interaction.user.tag,
              warnedAt: new Date()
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

      const warningCount = updatedMember.warnings.length;

      // =====================================
      // 4. CENTRALIZED SERVER LOG
      // =====================================

      const logSent = await logModeration(guild, {
        title: "⚠️ Member Warning",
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
            name: "📊 Total Warnings",
            value: String(warningCount),
            inline: true
          },
          {
            name: "📋 Reason",
            value: reason
          }
        ]
      });

      if (!logSent) {
        console.warn(
          "⚠️ Warning saved, but server log could not be sent."
        );
      }

      // =====================================
      // 5. NOTIFY MEMBER THROUGH DM
      // =====================================

      await target.send({
        embeds: [
          new EmbedBuilder()
            .setColor("#E67E22")
            .setTitle("⚠️ You received a warning")
            .setDescription(
              `You have been warned in **${guild.name}**.`
            )
            .addFields(
              {
                name: "Reason",
                value: reason
              },
              {
                name: "Total Warnings",
                value: String(warningCount)
              }
            )
            .setFooter({
              text: "8BittDRAGONS Moderation"
            })
            .setTimestamp()
        ]
      }).catch(() => null);

      // =====================================
      // 6. MODERATOR CONFIRMATION
      // =====================================

      return interaction.editReply(
        `✅ **${target.tag}** has been warned.\n\n` +
        `📋 Reason: ${reason}\n` +
        `📊 Total warnings: **${warningCount}**\n` +
        `💾 Warning saved in MongoDB.\n` +
        `${logSent ? "📊 Moderation log sent." : "⚠️ Warning log could not be sent."}`
      );

    } catch (error) {
      console.error("Warn command error:", error);

      return interaction.editReply(
        "❌ Could not save the warning. Please check the bot logs and MongoDB connection."
      ).catch(() => {});
    }
  }
};
