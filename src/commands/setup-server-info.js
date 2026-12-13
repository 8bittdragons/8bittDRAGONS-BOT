
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("setup-server-info")
    .setDescription("Post the official 8BittDRAGONS information panel."),

  async execute(interaction) {
    try {
      if (
        !interaction.memberPermissions?.has(
          PermissionFlagsBits.Administrator
        )
      ) {
        return interaction.reply({
          content: "❌ Only administrators can use this command.",
          flags: MessageFlags.Ephemeral
        });
      }

      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      const channel = interaction.channel;

      if (!channel || !channel.isTextBased() || !channel.send) {
        return interaction.editReply(
          "❌ Run this command inside a text channel."
        );
      }

      const requiredChannels = {
        rules: process.env.RULES_CHANNEL_ID,
        roles: process.env.ROLES_CHANNEL_ID || "1570743769253471708",
        support: process.env.SUPPORT_CHANNEL_ID
      };

      const missing = Object.entries(requiredChannels)
        .filter(([, id]) => !id);

      if (missing.length) {
        return interaction.editReply(
          "❌ Missing channel configuration: " +
          missing.map(([name]) => name).join(", ")
        );
      }

      const botMember = await interaction.guild.members.fetchMe();

      const permissions = channel.permissionsFor(botMember);

      if (
        !permissions?.has([
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks
        ])
      ) {
        return interaction.editReply(
          "❌ The bot needs View Channel, Send Messages and Embed Links permissions in this channel."
        );
      }

      const getChannelMention = async (id) => {
        const target = await interaction.guild.channels.fetch(id)
          .catch(() => null);

        if (!target) return "`Channel not found`";

        return `<#${target.id}>`;
      };

      const [rules, roles, support] = await Promise.all([
        getChannelMention(requiredChannels.rules),
        getChannelMention(requiredChannels.roles),
        getChannelMention(requiredChannels.support)
      ]);

      const embed = new EmbedBuilder()
        .setColor("#18C48F")
        .setTitle("🐉 WELCOME TO 8BITTDRAGONS")
        .setDescription(
          "🔥 **Your Community. Your Identity. Your Dragon Realm.**\n\n" +
          "Welcome to 8BittDRAGONS — a gaming community where players connect, compete, share and grow together."
        )
        .addFields(
          {
            name: "📜 SERVER RULES",
            value: `Read and accept our rules in ${rules}.`
          },
          {
            name: "🎭 CHOOSE YOUR ROLES",
            value: `Visit ${roles} and select your gaming interests.`
          },
          {
            name: "💬 COMMUNITY",
            value:
              "Chat, share memes, post gaming media and connect with other members."
          },
          {
            name: "🎯 VALORANT ARENA",
            value:
              "Find teammates, join voice channels and participate in custom matches."
          },
          {
            name: "📺 YOUTUBE",
            value:
              "Subscribe to our channel:\nhttps://www.youtube.com/@8BITTDRAGONS"
          },
          {
            name: "🎫 NEED HELP?",
            value: `Open a support ticket in ${support}.`
          }
        )
        .setFooter({
          text: "8BittDRAGONS • Rise With The Dragons"
        })
        .setTimestamp();

      await channel.send({
        embeds: [embed],
        allowedMentions: { parse: [] }
      });

      console.log("✅ Server information panel posted.");

      return interaction.editReply(
        "✅ Server information panel successfully posted!"
      );

    } catch (error) {
      console.error("❌ Server Info Command Error:", error);

      const errorMessage =
        error.code === 50013
          ? "❌ Discord denied permission. Check the bot's channel permissions."
          : "❌ Could not post the server information panel. Check the terminal.";

      if (interaction.deferred || interaction.replied) {
        return interaction.editReply(errorMessage).catch(() => null);
      }

      return interaction.reply({
        content: errorMessage,
        flags: MessageFlags.Ephemeral
      }).catch(() => null);
    }
  }
};
