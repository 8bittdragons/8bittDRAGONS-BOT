
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("setup-tickets")
    .setDescription("Create the 8BittDRAGONS Support Center panel")
    .setDefaultMemberPermissions(
      PermissionFlagsBits.ManageGuild
    ),

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    try {
      const embed = new EmbedBuilder()
        .setColor("#18C48F")
        .setAuthor({
          name: "8BittDRAGONS • Support Center"
        })
        .setTitle("🐉 Welcome to Dragon Support!")
        .setDescription(
          "Need assistance from our moderation team?\n\n" +
          "Select a category below to create your private support ticket.\n\n" +
          "### 🎫 Available Support Categories\n" +
          "🛡️ **Member Report** — Report scammers, harassment or rule violations.\n" +
          "💬 **General Support** — Ask questions or request help.\n" +
          "🐛 **Technical Issue** — Report bot or server problems.\n" +
          "👑 **Staff Assistance** — Contact our moderation team.\n\n" +
          "### 📌 Important\n" +
          "• Your ticket is private between you and the staff team.\n" +
          "• Please provide clear and accurate information.\n" +
          "• Avoid creating multiple tickets for the same issue."
        )
        .setFooter({
          text: "8BittDRAGONS • Rise with the Dragons"
        })
        .setTimestamp();

      const selectMenu = new StringSelectMenuBuilder()
        .setCustomId("ticket_category_select")
        .setPlaceholder("🎫 Select your ticket category")
        .addOptions(
          {
            label: "Member Report",
            description: "Report scams, harassment or rule violations",
            value: "member_report",
            emoji: "🛡️"
          },
          {
            label: "General Support",
            description: "Ask questions or request assistance",
            value: "general_support",
            emoji: "💬"
          },
          {
            label: "Technical Issue",
            description: "Report bot or server problems",
            value: "technical_issue",
            emoji: "🐛"
          },
          {
            label: "Staff Assistance",
            description: "Contact the moderation team",
            value: "staff_assistance",
            emoji: "👑"
          }
        );

      const row = new ActionRowBuilder()
        .addComponents(selectMenu);

      await interaction.channel.send({
        embeds: [embed],
        components: [row]
      });

      return interaction.editReply(
        "✅ 8BittDRAGONS Support Center panel has been created successfully!"
      );

    } catch (error) {
      console.error("Setup tickets error:", error);

      return interaction.editReply(
        "❌ Could not create the ticket panel. Check bot permissions."
      );
    }
  }
};
