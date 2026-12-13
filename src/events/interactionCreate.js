
"use strict";

const {
  Events,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  AttachmentBuilder
} = require("discord.js");

const Member = require("../models/Member");
const Ticket = require("../models/Ticket");
const Suggestion = require("../models/Suggestion");
const Report = require("../models/Report");

const { generateTranscript } = require("../utils/ticketTranscript");
const { getNextTicketNumber } = require("../utils/ticketNumber");

const TICKET_CATEGORIES = {
  member_report: {
    label: "Member Report",
    emoji: "🛡️"
  },
  general_support: {
    label: "General Support",
    emoji: "💬"
  },
  technical_issue: {
    label: "Technical Issue",
    emoji: "🐛"
  },
  staff_assistance: {
    label: "Staff Assistance",
    emoji: "👑"
  }
};

// =====================================
// STAFF HELPERS
// =====================================

function getStaffRoleIds() {
  return (process.env.TICKET_STAFF_ROLE_IDS || "")
    .split(",")
    .map(id => id.trim())
    .filter(Boolean);
}

function isTicketStaff(member) {
  if (!member) return false;

  const staffRoleIds = getStaffRoleIds();

  return (
    member.id === member.guild.ownerId ||
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.roles.cache.some(role => staffRoleIds.includes(role.id))
  );
}

async function sendTicketLog(guild, embed, extra = {}) {
  try {
    const logChannelId = process.env.LOG_CHANNEL_ID;

    if (!logChannelId) {
      console.warn("LOG_CHANNEL_ID is not configured.");
      return false;
    }

    const logChannel = await guild.channels
      .fetch(logChannelId)
      .catch(() => null);

    if (
      !logChannel ||
      !logChannel.isTextBased() ||
      typeof logChannel.send !== "function"
    ) {
      console.warn("Log channel is unavailable.");
      return false;
    }

    const botMember = await guild.members.fetchMe();
    const permissions = logChannel.permissionsFor(botMember);

    if (!permissions?.has([
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks
    ])) {
      console.warn("Bot lacks permissions to send logs.");
      return false;
    }

    await logChannel.send({
      embeds: [embed],
      allowedMentions: { parse: [] },
      ...extra
    });

    return true;
  } catch (error) {
    console.error("Log sending error:", error);
    return false;
  }
}

function getTicketButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticket_claim")
      .setLabel("Claim Ticket")
      .setEmoji("🙋")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("ticket_close")
      .setLabel("Close Ticket")
      .setEmoji("🔒")
      .setStyle(ButtonStyle.Danger)
  );
}

// =====================================
// MAIN INTERACTION HANDLER
// =====================================

module.exports = client => {
  client.on(Events.InteractionCreate, async interaction => {

    // =====================================
    // 1. ACCEPT RULES BUTTON
    // =====================================

    if (
      interaction.isButton() &&
      interaction.customId === "accept_rules"
    ) {
      try {
        if (!interaction.guild) {
          return interaction.reply({
            content: "❌ Use this button inside the server.",
            flags: MessageFlags.Ephemeral
          });
        }

        await interaction.deferReply({
          flags: MessageFlags.Ephemeral
        });

        const guild = interaction.guild;
        const verifiedRoleId = process.env.VERIFIED_ROLE_ID;

        if (!verifiedRoleId) {
          return interaction.editReply(
            "❌ Verified role is not configured."
          );
        }

        const member = await guild.members.fetch(interaction.user.id);
        const verifiedRole = await guild.roles.fetch(verifiedRoleId);
        const botMember = await guild.members.fetchMe();

        if (!verifiedRole) {
          return interaction.editReply("❌ Verified role not found.");
        }

        if (
          !botMember.permissions.has(PermissionFlagsBits.ManageRoles) ||
          verifiedRole.managed ||
          verifiedRole.position >= botMember.roles.highest.position
        ) {
          return interaction.editReply(
            "❌ Check my Manage Roles permission and role hierarchy."
          );
        }

        if (member.roles.cache.has(verifiedRole.id)) {
          return interaction.editReply(
            "✅ You are already verified!"
          );
        }

        await member.roles.add(
          verifiedRole,
          "Accepted 8BittDRAGONS server rules"
        );

        try {
          await Member.findOneAndUpdate(
            {
              guildId: guild.id,
              userId: member.id
            },
            {
              $set: {
                username: interaction.user.username,
                isVerified: true,
                verifiedAt: new Date()
              },
              $setOnInsert: {
                guildId: guild.id,
                userId: member.id,
                accountCreatedAt: interaction.user.createdAt,
                joinedAt: member.joinedAt || new Date(),
                isMember: true,
                joinCount: 1
              }
            },
            {
              upsert: true,
              new: true,
              setDefaultsOnInsert: true
            }
          );
        } catch (dbError) {
          console.error("Verification MongoDB error:", dbError);
        }

        return interaction.editReply(
          "🎉 **Verification successful!** Welcome to 8BittDRAGONS!"
        );

      } catch (error) {
        console.error("Rules verification error:", error);

        if (interaction.deferred || interaction.replied) {
          return interaction.editReply(
            "❌ Verification failed. Contact a moderator."
          ).catch(console.error);
        }

        return interaction.reply({
          content: "❌ Verification failed. Contact a moderator.",
          flags: MessageFlags.Ephemeral
        }).catch(console.error);
      }
    }

    // =====================================
    // 2. TICKET CATEGORY DROPDOWN
    // =====================================

    if (
      interaction.isStringSelectMenu() &&
      interaction.customId === "ticket_category_select"
    ) {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      let createdChannel = null;

      try {
        const guild = interaction.guild;

        if (!guild) {
          return interaction.editReply(
            "❌ Tickets can only be created inside the server."
          );
        }

        const categoryKey = interaction.values[0];
        const category = TICKET_CATEGORIES[categoryKey];

        if (!category) {
          return interaction.editReply("❌ Invalid ticket category.");
        }

        const existingTicket = await Ticket.findOne({
          guildId: guild.id,
          userId: interaction.user.id,
          status: { $in: ["open", "claimed"] }
        });

        if (existingTicket) {
          const existingChannel = await guild.channels
            .fetch(existingTicket.channelId)
            .catch(() => null);

          if (existingChannel) {
            return interaction.editReply(
              `⚠️ You already have an open ticket: ${existingChannel}`
            );
          }

          existingTicket.status = "closed";
          existingTicket.closedAt = new Date();
          existingTicket.closedBy = client.user.id;
          await existingTicket.save();
        }

        const botMember = await guild.members.fetchMe();

        if (!botMember.permissions.has(
          PermissionFlagsBits.ManageChannels
        )) {
          return interaction.editReply(
            "❌ I need Manage Channels permission to create tickets."
          );
        }

        const staffRoleIds = getStaffRoleIds();

        if (staffRoleIds.length === 0) {
          return interaction.editReply(
            "❌ Configure TICKET_STAFF_ROLE_IDS in your .env first."
          );
        }

        const staffRoles = [];

        for (const roleId of staffRoleIds) {
          const role = await guild.roles.fetch(roleId).catch(() => null);

          if (role) staffRoles.push(role);
        }

        if (staffRoles.length === 0) {
          return interaction.editReply(
            "❌ None of the configured ticket staff roles were found."
          );
        }

        const ticketNumber = await getNextTicketNumber(guild.id);
        const ticketName = `ticket-${String(ticketNumber).padStart(4, "0")}`;

        const permissionOverwrites = [
          {
            id: guild.roles.everyone.id,
            deny: [PermissionFlagsBits.ViewChannel]
          },
          {
            id: interaction.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory,
              PermissionFlagsBits.AttachFiles,
              PermissionFlagsBits.EmbedLinks
            ]
          },
          {
            id: client.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory,
              PermissionFlagsBits.ManageChannels,
              PermissionFlagsBits.ManageMessages
            ]
          },
          ...staffRoles.map(role => ({
            id: role.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory,
              PermissionFlagsBits.ManageMessages
            ]
          }))
        ];

        createdChannel = await guild.channels.create({
          name: ticketName,
          type: ChannelType.GuildText,
          parent: interaction.channel?.parentId || undefined,
          topic: `Ticket #${ticketNumber} | ${category.label} | Created by ${interaction.user.tag}`,
          permissionOverwrites,
          reason: `Support ticket created by ${interaction.user.tag}`
        });

        try {
          await Ticket.create({
            guildId: guild.id,
            channelId: createdChannel.id,
            ticketNumber,
            userId: interaction.user.id,
            username: interaction.user.username,
            category: categoryKey,
            description: "Awaiting member's message.",
            status: "open"
          });
        } catch (dbError) {
          await createdChannel.delete(
            "Ticket database creation failed"
          ).catch(console.error);

          createdChannel = null;
          throw dbError;
        }

        const embed = new EmbedBuilder()
          .setColor("#18C48F")
          .setTitle(`${category.emoji} ${category.label}`)
          .setDescription(
            `Welcome ${interaction.user}!\n\n` +
            "Your private support ticket has been created.\n" +
            "Please describe your issue clearly and provide relevant screenshots or evidence."
          )
          .addFields(
            {
              name: "Ticket Number",
              value: `#${ticketNumber}`,
              inline: true
            },
            {
              name: "Created By",
              value: interaction.user.tag,
              inline: true
            },
            {
              name: "Status",
              value: "🟢 Open",
              inline: true
            }
          )
          .setFooter({
            text: "8BittDRAGONS Support Team"
          })
          .setTimestamp();

        await createdChannel.send({
          content:
            `${interaction.user} ` +
            staffRoles.map(role => `<@&${role.id}>`).join(" "),
          embeds: [embed],
          components: [getTicketButtons()],
          allowedMentions: {
            users: [interaction.user.id],
            roles: staffRoles.map(role => role.id)
          }
        });

        return interaction.editReply(
          `✅ Your ticket has been created: ${createdChannel}`
        );

      } catch (error) {
        console.error("Ticket creation error:", error);

        if (createdChannel) {
          await createdChannel.delete(
            "Ticket creation did not complete"
          ).catch(console.error);
        }

        return interaction.editReply(
          "❌ Could not create your ticket. Check bot permissions, staff role IDs and MongoDB."
        );
      }
    }

    // =====================================
    // 3. CLAIM AND CLOSE TICKET BUTTONS
    // =====================================

    if (
      interaction.isButton() &&
      ["ticket_claim", "ticket_close"].includes(interaction.customId)
    ) {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      try {
        const guild = interaction.guild;

        if (!guild) {
          return interaction.editReply(
            "❌ This action can only be used inside the server."
          );
        }

        const ticket = await Ticket.findOne({
          guildId: guild.id,
          channelId: interaction.channelId
        });

        if (!ticket) {
          return interaction.editReply(
            "❌ This channel is not a registered ticket."
          );
        }

        const member = await guild.members.fetch(interaction.user.id);

        if (!isTicketStaff(member)) {
          return interaction.editReply(
            "❌ Only authorized staff members can manage tickets."
          );
        }

        if (interaction.customId === "ticket_claim") {
          if (ticket.status === "closed") {
            return interaction.editReply(
              "❌ This ticket is already closed."
            );
          }

          if (ticket.claimedBy) {
            return interaction.editReply(
              `⚠️ This ticket has already been claimed by <@${ticket.claimedBy}>.`
            );
          }

          ticket.status = "claimed";
          ticket.claimedBy = interaction.user.id;
          await ticket.save();

          await interaction.channel.send({
            content: `🙋 This ticket has been claimed by ${interaction.user}.`,
            allowedMentions: { users: [interaction.user.id] }
          });

          await sendTicketLog(
            guild,
            new EmbedBuilder()
              .setColor("#3498DB")
              .setTitle("🙋 Ticket Claimed")
              .addFields(
                {
                  name: "Ticket",
                  value: `#${ticket.ticketNumber}`,
                  inline: true
                },
                {
                  name: "Claimed By",
                  value: `${interaction.user.tag} (${interaction.user.id})`,
                  inline: true
                },
                {
                  name: "Channel",
                  value: `${interaction.channel}`,
                  inline: true
                }
              )
              .setTimestamp()
          );

          return interaction.editReply(
            "✅ You have successfully claimed this ticket."
          );
        }

        if (ticket.status === "closed") {
          return interaction.editReply(
            "⚠️ This ticket is already closed."
          );
        }

        const transcriptHtml = await generateTranscript(interaction.channel);

        const transcriptFile = new AttachmentBuilder(
          Buffer.from(transcriptHtml, "utf8"),
          {
            name: `ticket-${ticket.ticketNumber}-transcript.html`
          }
        );

        const logChannelId = process.env.LOG_CHANNEL_ID;

        const logChannel = logChannelId
          ? await guild.channels.fetch(logChannelId).catch(() => null)
          : null;

        if (
          !logChannel ||
          !logChannel.isTextBased() ||
          typeof logChannel.send !== "function"
        ) {
          throw new Error("LOG_CHANNEL_ID is missing or unavailable.");
        }

        await logChannel.send({
          content:
            `📄 **Ticket Transcript | #${ticket.ticketNumber}**\n` +
            `**Channel:** #${interaction.channel.name}\n` +
            `**Created by:** <@${ticket.userId}>\n` +
            `**Closed by:** <@${interaction.user.id}>`,
          files: [transcriptFile],
          allowedMentions: {
            users: [ticket.userId, interaction.user.id]
          }
        });

        ticket.status = "closed";
        ticket.closedBy = interaction.user.id;
        ticket.closedAt = new Date();
        await ticket.save();

        await interaction.channel.permissionOverwrites.edit(
          ticket.userId,
          {
            ViewChannel: false,
            SendMessages: false
          }
        );

        await interaction.channel.setName(
          `closed-${interaction.channel.name}`.slice(0, 100)
        );

        const disabledRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("ticket_claim")
            .setLabel("Claim Ticket")
            .setEmoji("🙋")
            .setStyle(ButtonStyle.Primary)
            .setDisabled(true),

          new ButtonBuilder()
            .setCustomId("ticket_close")
            .setLabel("Closed")
            .setEmoji("🔒")
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(true)
        );

        await interaction.message.edit({
          components: [disabledRow]
        });

        await interaction.channel.send({
          embeds: [
            new EmbedBuilder()
              .setColor("#E74C3C")
              .setTitle("🔒 Ticket Closed")
              .setDescription(
                `Closed by ${interaction.user}.\n\n` +
                "📄 Transcript has been saved in #server-logs."
              )
              .setTimestamp()
          ],
          allowedMentions: { users: [interaction.user.id] }
        });

        await sendTicketLog(
          guild,
          new EmbedBuilder()
            .setColor("#E74C3C")
            .setTitle("🔒 Ticket Closed")
            .addFields(
              {
                name: "Ticket",
                value: `#${ticket.ticketNumber}`,
                inline: true
              },
              {
                name: "Created By",
                value: `<@${ticket.userId}>`,
                inline: true
              },
              {
                name: "Closed By",
                value: `${interaction.user.tag} (${interaction.user.id})`,
                inline: true
              },
              {
                name: "Channel",
                value: `#${interaction.channel.name}`,
                inline: true
              }
            )
            .setTimestamp()
        );

        return interaction.editReply(
          "✅ Ticket closed successfully. Transcript uploaded to server logs."
        );

      } catch (error) {
        console.error("Ticket button error:", error);

        return interaction.editReply(
          "❌ Could not complete this ticket action. Check bot permissions."
        ).catch(console.error);
      }
    }

    // =====================================
    // 4. SELF-SERVICE ROLE BUTTONS
    // =====================================

    if (
      interaction.isButton() &&
      ["selfrole_gamer", "selfrole_valorant"].includes(interaction.customId)
    ) {
      try {
        if (!interaction.guild) {
          return interaction.reply({
            content: "❌ Use this button inside the server.",
            flags: MessageFlags.Ephemeral
          });
        }

        await interaction.deferReply({
          flags: MessageFlags.Ephemeral
        });

        const roleConfig = {
          selfrole_gamer: {
            id: process.env.GAMER_ROLE_ID,
            name: "🎮 Gamer"
          },
          selfrole_valorant: {
            id: process.env.VALORANT_PRO_ROLE_ID,
            name: "🎯 Valorant Pro"
          }
        };

        const config = roleConfig[interaction.customId];

        if (!config.id) {
          return interaction.editReply(
            "❌ This role is not configured in the bot."
          );
        }

        const guild = interaction.guild;
        const member = await guild.members.fetch(interaction.user.id);
        const role = await guild.roles.fetch(config.id);
        const botMember = await guild.members.fetchMe();

        if (!role) {
          return interaction.editReply("❌ Role not found.");
        }

        if (
          !botMember.permissions.has(PermissionFlagsBits.ManageRoles) ||
          role.managed ||
          role.position >= botMember.roles.highest.position
        ) {
          return interaction.editReply(
            "❌ The bot needs Manage Roles permission and must be above this role."
          );
        }

        if (member.roles.cache.has(role.id)) {
          await member.roles.remove(role);

          return interaction.editReply(
            `✅ Removed ${config.name} from your profile.`
          );
        }

        await member.roles.add(role);

        return interaction.editReply(
          `🎉 Successfully added ${config.name} to your profile!`
        );

      } catch (error) {
        console.error("Self-service role error:", error);

        if (interaction.deferred || interaction.replied) {
          return interaction.editReply(
            "❌ Could not update your role. Please contact staff."
          ).catch(console.error);
        }
      }
    }

    // =====================================
    // 5. SUGGESTION STAFF REVIEW BUTTONS
    // =====================================

    if (
      interaction.isButton() &&
      (
        interaction.customId.startsWith("suggest_approve:") ||
        interaction.customId.startsWith("suggest_reject:")
      )
    ) {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      try {
        if (!interaction.guild) {
          return interaction.editReply(
            "❌ This action can only be used inside the server."
          );
        }

        const member = await interaction.guild.members.fetch(
          interaction.user.id
        );

        if (!isTicketStaff(member)) {
          return interaction.editReply(
            "❌ Only authorized staff can review suggestions."
          );
        }

        const [action, suggestionId] = interaction.customId.split(":");

        const newStatus =
          action === "suggest_approve" ? "approved" : "rejected";

        const suggestion = await Suggestion.findOneAndUpdate(
          {
            _id: suggestionId,
            guildId: interaction.guildId,
            channelId: interaction.channelId,
            messageId: interaction.message.id,
            status: "pending"
          },
          {
            $set: {
              status: newStatus,
              reviewedBy: interaction.user.id,
              reviewedAt: new Date()
            }
          },
          { new: true }
        );

        if (!suggestion) {
          return interaction.editReply(
            "⚠️ This suggestion was already reviewed or could not be found."
          );
        }

        const originalEmbed = interaction.message.embeds[0];

        if (!originalEmbed) {
          throw new Error("Suggestion embed not found.");
        }

        const updatedEmbed = EmbedBuilder.from(originalEmbed)
          .setColor(newStatus === "approved" ? "#18C48F" : "#E74C3C")
          .addFields({
            name: "Staff Decision",
            value:
              `${newStatus === "approved" ? "✅ Approved" : "❌ Rejected"} ` +
              `by ${interaction.user}`,
            inline: false
          });

        const disabledRows = interaction.message.components.map(row =>
          new ActionRowBuilder().addComponents(
            row.components.map(component =>
              ButtonBuilder.from(component).setDisabled(true)
            )
          )
        );

        await interaction.message.edit({
          embeds: [updatedEmbed],
          components: disabledRows
        });

        await sendTicketLog(
          interaction.guild,
          new EmbedBuilder()
            .setColor(newStatus === "approved" ? "#18C48F" : "#E74C3C")
            .setTitle(
              newStatus === "approved"
                ? "✅ Suggestion Approved"
                : "❌ Suggestion Rejected"
            )
            .addFields(
              {
                name: "Suggestion ID",
                value: String(suggestion._id),
                inline: true
              },
              {
                name: "Reviewed By",
                value: interaction.user.tag,
                inline: true
              },
              {
                name: "Channel",
                value: `${interaction.channel}`,
                inline: true
              }
            )
            .setTimestamp()
        );

        return interaction.editReply(
          `✅ Suggestion ${newStatus} successfully.`
        );

      } catch (error) {
        console.error("Suggestion staff review error:", error);

        return interaction.editReply(
          "❌ Could not review this suggestion. Please try again."
        ).catch(console.error);
      }
    }

    // =====================================
    // 6. SUGGESTION VOTING BUTTONS
    // =====================================

    if (
      interaction.isButton() &&
      (
        interaction.customId.startsWith("suggest_upvote:") ||
        interaction.customId.startsWith("suggest_downvote:")
      )
    ) {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      try {
        const [action, suggestionId] = interaction.customId.split(":");

        const suggestion = await Suggestion.findOne({
          _id: suggestionId,
          guildId: interaction.guildId,
          channelId: interaction.channelId,
          messageId: interaction.message.id
        });

        if (!suggestion) {
          return interaction.editReply("❌ Suggestion not found.");
        }

        if (suggestion.status !== "pending") {
          return interaction.editReply(
            "⚠️ Voting is closed for this suggestion."
          );
        }

        const userId = interaction.user.id;
        const upvotes = suggestion.upvotes || [];
        const downvotes = suggestion.downvotes || [];

        if (action === "suggest_upvote") {
          const alreadyVoted = upvotes.includes(userId);

          suggestion.upvotes = upvotes.filter(id => id !== userId);
          suggestion.downvotes = downvotes.filter(id => id !== userId);

          if (!alreadyVoted) {
            suggestion.upvotes.push(userId);
          }
        } else {
          const alreadyVoted = downvotes.includes(userId);

          suggestion.downvotes = downvotes.filter(id => id !== userId);
          suggestion.upvotes = upvotes.filter(id => id !== userId);

          if (!alreadyVoted) {
            suggestion.downvotes.push(userId);
          }
        }

        await suggestion.save();

        const originalEmbed = interaction.message.embeds[0];

        if (!originalEmbed) {
          throw new Error("Suggestion embed not found.");
        }

        const updatedEmbed = EmbedBuilder.from(originalEmbed);

        const voteFieldIndex = updatedEmbed.data.fields?.findIndex(
          field => field.name === "🗳️ Votes"
        );

        if (voteFieldIndex !== undefined && voteFieldIndex >= 0) {
          updatedEmbed.spliceFields(voteFieldIndex, 1, {
            name: "🗳️ Votes",
            value:
              `👍 ${suggestion.upvotes.length} Upvotes | ` +
              `👎 ${suggestion.downvotes.length} Downvotes`
          });
        }

        await interaction.message.edit({
          embeds: [updatedEmbed]
        });

        return interaction.editReply(
          "✅ Your vote has been updated successfully!"
        );

      } catch (error) {
        console.error("Suggestion voting error:", error);

        return interaction.editReply(
          "❌ Could not update your vote. Please try again."
        ).catch(console.error);
      }
    }

    // =====================================
    // 7. REPORT STAFF MANAGEMENT BUTTONS
    // IMPORTANT: THIS MUST BE BEFORE THE
    // SLASH COMMAND GUARD BELOW.
    // =====================================

    if (
      interaction.isButton() &&
      (
        interaction.customId.startsWith("report_claim:") ||
        interaction.customId.startsWith("report_resolve:") ||
        interaction.customId.startsWith("report_reject:")
      )
    ) {
      // Acknowledge immediately to prevent Discord's timeout.
      try {
        await interaction.deferReply({
          flags: MessageFlags.Ephemeral
        });
      } catch (ackError) {
        console.error("Report interaction acknowledgement error:", ackError);
        return;
      }

      try {
        const guild = interaction.guild;

        if (!guild) {
          return interaction.editReply(
            "❌ This action can only be used inside the server."
          );
        }

        const staffMember = await guild.members.fetch(
          interaction.user.id
        );

        if (!isTicketStaff(staffMember)) {
          return interaction.editReply(
            "❌ Only authorized staff members can manage reports."
          );
        }

        const [action, reportId] = interaction.customId.split(":");

        if (!["report_claim", "report_resolve", "report_reject"].includes(action)) {
          return interaction.editReply("❌ Invalid report action.");
        }

        const report = await Report.findOne({
          _id: reportId,
          guildId: guild.id,
          reportChannelId: interaction.channelId,
          reportMessageId: interaction.message.id
        });

        if (!report) {
          return interaction.editReply("❌ Report not found.");
        }

        if (["resolved", "rejected"].includes(report.status)) {
          return interaction.editReply(
            "⚠️ This report has already been closed."
          );
        }

        let newStatus;
        let actionTitle;
        let actionColor;

        if (action === "report_claim") {
          newStatus = "claimed";
          actionTitle = "🙋 Report Claimed";
          actionColor = "#3498DB";
        } else if (action === "report_resolve") {
          newStatus = "resolved";
          actionTitle = "✅ Report Resolved";
          actionColor = "#18C48F";
        } else {
          newStatus = "rejected";
          actionTitle = "❌ Report Rejected";
          actionColor = "#E74C3C";
        }

        const allowedPreviousStatuses =
          action === "report_claim"
            ? ["pending"]
            : ["pending", "claimed"];

        const updateFields = {
          status: newStatus,
          updatedAt: new Date()
        };

        if (action === "report_claim") {
          updateFields.claimedBy = interaction.user.id;
        } else {
          updateFields.resolvedBy = interaction.user.id;
        }

        // Atomic update prevents two staff members from
        // processing the same report at the same time.
        const updatedReport = await Report.findOneAndUpdate(
          {
            _id: reportId,
            guildId: guild.id,
            reportChannelId: interaction.channelId,
            reportMessageId: interaction.message.id,
            status: { $in: allowedPreviousStatuses }
          },
          {
            $set: updateFields
          },
          { new: true }
        );

        if (!updatedReport) {
          return interaction.editReply(
            "⚠️ Another staff member has already updated this report. Please try again."
          );
        }

        const statusLabels = {
          pending: "🟡 Pending",
          claimed: `🔵 Claimed by <@${updatedReport.claimedBy}>`,
          resolved: "✅ Resolved",
          rejected: "❌ Rejected"
        };

        const originalEmbed = interaction.message.embeds[0];

        if (!originalEmbed) {
          throw new Error("Original report embed not found.");
        }

        const updatedEmbed = EmbedBuilder.from(originalEmbed);

        const fields = updatedEmbed.data.fields || [];

        const statusIndex = fields.findIndex(
          field => field.name === "📌 Status"
        );

        if (statusIndex !== -1) {
          fields[statusIndex] = {
            ...fields[statusIndex],
            value: statusLabels[newStatus]
          };
        } else {
          fields.push({
            name: "📌 Status",
            value: statusLabels[newStatus],
            inline: true
          });
        }

        const staffActionIndex = fields.findIndex(
          field => field.name === "👮 Staff Action"
        );

        const staffActionField = {
          name: "👮 Staff Action",
          value:
            `${actionTitle}\n` +
            `**Staff:** ${interaction.user.tag}\n` +
            `**Status:** ${statusLabels[newStatus]}`,
          inline: false
        };

        if (staffActionIndex >= 0) {
          fields[staffActionIndex] = staffActionField;
        } else {
          fields.push(staffActionField);
        }

        updatedEmbed
          .setFields(fields)
          .setColor(actionColor);

        const isClosed = ["resolved", "rejected"].includes(newStatus);

        const buttons = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`report_claim:${reportId}`)
            .setLabel("Claim")
            .setEmoji("🙋")
            .setStyle(ButtonStyle.Primary)
            .setDisabled(true),

          new ButtonBuilder()
            .setCustomId(`report_resolve:${reportId}`)
            .setLabel("Resolve")
            .setEmoji("✅")
            .setStyle(ButtonStyle.Success)
            .setDisabled(isClosed),

          new ButtonBuilder()
            .setCustomId(`report_reject:${reportId}`)
            .setLabel("Reject")
            .setEmoji("❌")
            .setStyle(ButtonStyle.Danger)
            .setDisabled(isClosed)
        );

        // Update the Discord report message.
        await interaction.message.edit({
          embeds: [updatedEmbed],
          components: [buttons]
        });

        await sendTicketLog(
          guild,
          new EmbedBuilder()
            .setColor(actionColor)
            .setTitle(actionTitle)
            .addFields(
              {
                name: "Report ID",
                value: String(updatedReport._id),
                inline: true
              },
              {
                name: "Reported Member",
                value: `<@${updatedReport.reportedUserId}>`,
                inline: true
              },
              {
                name: "Staff Member",
                value: `${interaction.user.tag} (${interaction.user.id})`,
                inline: false
              },
              {
                name: "New Status",
                value: statusLabels[newStatus],
                inline: true
              }
            )
            .setTimestamp()
        );

        return interaction.editReply(
          `✅ Report successfully updated to **${newStatus}**.`
        );

      } catch (error) {
        console.error("Report management error:", error);

        return interaction.editReply(
          "❌ Could not update this report. Please check the bot permissions and MongoDB."
        ).catch(console.error);
      }
    }

    // =====================================
    // 8. SLASH COMMANDS
    // ALL BUTTON AND SELECT HANDLERS MUST
    // BE ABOVE THIS GUARD.
    // =====================================

    if (!interaction.isChatInputCommand()) return;

    const command = client.commands.get(
      interaction.commandName
    );

    if (!command) {
      return interaction.reply({
        content: "❌ Command not found.",
        flags: MessageFlags.Ephemeral
      }).catch(console.error);
    }

    try {
      await command.execute(interaction);

    } catch (error) {
      console.error(
        `Command error (${interaction.commandName}):`,
        error
      );

      const reply = {
        content: "❌ Something went wrong while executing this command.",
        flags: MessageFlags.Ephemeral
      };

      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(reply).catch(console.error);
      } else {
        await interaction.reply(reply).catch(console.error);
      }
    }
  });
};
