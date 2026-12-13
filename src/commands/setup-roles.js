
"use strict";

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("setup-roles")
    .setDescription("Create the 8BittDRAGONS self-service roles panel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    try {
      await interaction.deferReply({ ephemeral: true });

      const gamerId = process.env.GAMER_ROLE_ID;
      const valorantId = process.env.VALORANT_PRO_ROLE_ID;

      if (!gamerId || !valorantId) {
        return interaction.editReply(
          "❌ Gamer or Valorant role ID is missing from .env."
        );
      }

      const gamerRole = await interaction.guild.roles.fetch(gamerId);
      const valorantRole = await interaction.guild.roles.fetch(valorantId);

      if (!gamerRole || !valorantRole) {
        return interaction.editReply(
          "❌ Could not find one or both configured roles."
        );
      }

      const embed = new EmbedBuilder()
        .setColor(0x18C48F)
        .setTitle("🐉 8BITTDRAGONS — CHOOSE YOUR ROLES")
        .setDescription(
          "Welcome to the Dragon community!\n\n" +
          "Choose your interests using the buttons below.\n" +
          "You can add or remove these roles whenever you want.\n\n" +
          "🎮 **Gamer**\n" +
          "For gaming community members.\n\n" +
          "🎯 **Valorant Pro**\n" +
          "For Valorant players and squad members.\n\n" +
          "Click a button again to remove its role."
        )
        .setFooter({
          text: "8BittDRAGONS • Your Community, Your Identity"
        })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("selfrole_gamer")
          .setLabel("Gamer")
          .setEmoji("🎮")
          .setStyle(ButtonStyle.Primary),

        new ButtonBuilder()
          .setCustomId("selfrole_valorant")
          .setLabel("Valorant Pro")
          .setEmoji("🎯")
          .setStyle(ButtonStyle.Success)
      );

      await interaction.channel.send({
        embeds: [embed],
        components: [row]
      });

      return interaction.editReply(
        `✅ Roles panel created in ${interaction.channel}.`
      );

    } catch (error) {
      console.error("Setup roles error:", error);

      return interaction.editReply(
        "❌ Could not create the roles panel. Check bot permissions."
      );
    }
  }
};
