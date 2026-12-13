
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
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

module.exports = {
  data: new SlashCommandBuilder()
    .setName("ticket-reopen")
    .setDescription("Reopen a previously closed support ticket"),

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    try {
      const guild = interaction.guild;
      const member = await guild.members.fetch(interaction.user.id);

      if (!isTicketStaff(member)) {
        return interaction.editReply(
          "❌ Only authorized ticket staff can reopen tickets."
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

      if (ticket.status !== "closed") {
        return interaction.editReply(
          "⚠️ This ticket is not closed."
        );
      }

      const channel = interaction.channel;

      const botMember = await guild.members.fetchMe();

      if (
        !channel.permissionsFor(botMember)?.has(
          PermissionFlagsBits.ManageChannels
        )
      ) {
        return interaction.editReply(
          "❌ I need Manage Channels permission."
        );
      }

      // Restore access for the ticket creator.
      await channel.permissionOverwrites.edit(ticket.userId, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true,
        AttachFiles: true,
        EmbedLinks: true
      });

      // Update ticket status in MongoDB.
      ticket.status = "open";
      await ticket.save();

      // Remove the closed prefix from the channel name.
      const newName = channel.name.startsWith("closed-")
        ? channel.name.slice(7)
        : channel.name;

      if (channel.name !== newName) {
        await channel.setName(newName.slice(0, 100));
      }

      // Restore active ticket buttons.
      const buttons = new ActionRowBuilder().addComponents(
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

      await channel.send({
        content: `🔓 This ticket has been reopened by ${interaction.user}.\n<@${ticket.userId}> can continue the conversation.`,
        components: [buttons],
        allowedMentions: {
          users: [ticket.userId]
        }
      });

      const embed = new EmbedBuilder()
        .setColor("#18C48F")
        .setTitle("🔓 Ticket Reopened")
        .setDescription(
          `Ticket #${ticket.ticketNumber} has been reopened.\n\n` +
          `**Reopened by:** ${interaction.user}\n` +
          `**Member:** <@${ticket.userId}>`
        )
        .setTimestamp();

      await channel.send({ embeds: [embed] });

      return interaction.editReply(
        `✅ Ticket #${ticket.ticketNumber} has been reopened successfully.`
      );

    } catch (error) {
      console.error("Ticket reopen error:", error);

      return interaction.editReply(
        "❌ Could not reopen this ticket. Check bot permissions and MongoDB."
      );
    }
  }
};
