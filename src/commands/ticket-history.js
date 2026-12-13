
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits
} = require("discord.js");

const Ticket = require("../models/Ticket");

function getStaffRoleIds() {
  return (process.env.TICKET_STAFF_ROLE_IDS || "")
    .split(",")
    .map(id => id.trim())
    .filter(Boolean);
}

function isTicketStaff(member) {
  return (
    member.id === member.guild.ownerId ||
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.roles.cache.some(role =>
      getStaffRoleIds().includes(role.id)
    )
  );
}

const categoryNames = {
  member_report: "Member Report",
  general_support: "General Support",
  technical_issue: "Technical Issue",
  staff_assistance: "Staff Assistance"
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName("ticket-history")
    .setDescription("View a member's previous support tickets")
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("Member whose ticket history you want to view")
        .setRequired(true)
    ),

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    try {
      const moderator = interaction.member;

      if (!isTicketStaff(moderator)) {
        return interaction.editReply(
          "❌ Only authorized ticket staff can view ticket history."
        );
      }

      const target = interaction.options.getUser("member");

      const tickets = await Ticket.find({
        guildId: interaction.guild.id,
        userId: target.id
      })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();

      if (!tickets.length) {
        return interaction.editReply(
          `📭 No ticket history found for ${target.tag}.`
        );
      }

      const embed = new EmbedBuilder()
        .setColor("#18C48F")
        .setTitle("🎫 8BittDRAGONS — Ticket History")
        .setDescription(
          `**Member:** ${target.tag}\n` +
          `**User ID:** ${target.id}\n` +
          `**Tickets found:** ${tickets.length}\n\n` +
          "Showing the latest 10 tickets."
        )
        .setThumbnail(target.displayAvatarURL())
        .setTimestamp();

      for (const ticket of tickets) {
        const status =
          ticket.status === "closed"
            ? "🔒 Closed"
            : ticket.status === "claimed"
              ? "🙋 Claimed"
              : "🟢 Open";

        embed.addFields({
          name: `Ticket #${ticket.ticketNumber} — ${status}`,
          value:
            `**Category:** ${categoryNames[ticket.category] || ticket.category}\n` +
            `**Created:** <t:${Math.floor(new Date(ticket.createdAt).getTime() / 1000)}:f>\n` +
            `**Claimed by:** ${ticket.claimedBy ? `<@${ticket.claimedBy}>` : "Not claimed"}\n` +
            `**Closed by:** ${ticket.closedBy ? `<@${ticket.closedBy}>` : "Not closed"}`
        });
      }

      return interaction.editReply({
        embeds: [embed]
      });

    } catch (error) {
      console.error("Ticket history error:", error);

      return interaction.editReply(
        "❌ Could not retrieve ticket history. Check MongoDB and bot logs."
      );
    }
  }
};
