
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits
} = require("discord.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("youtube-test")
    .setDescription("Test the 8BittDRAGONS YouTube announcement system.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    try {
      await interaction.deferReply({ ephemeral: true });

      const channelId = process.env.YOUTUBE_ANNOUNCE_CHANNEL_ID;

      const channel = await interaction.guild.channels.fetch(channelId);

      if (!channel || !channel.isTextBased()) {
        return interaction.editReply(
          "❌ YouTube announcement channel was not found."
        );
      }

      const videoUrl = "https://www.youtube.com/@8BITTDRAGONS";

      const embed = new EmbedBuilder()
        .setColor(0xFF0000)
        .setTitle("🐉 YOUTUBE TEST ANNOUNCEMENT")
        .setDescription(
          "**8BITTDRAGONS YouTube notification system is working!**\n\n" +
          "🔥 This is a test announcement.\n\n" +
          `🎬 [VISIT OUR CHANNEL](${videoUrl})`
        )
        .setURL(videoUrl)
        .setFooter({
          text: "8BITTDRAGONS • YouTube Notification Test"
        })
        .setTimestamp();

      await channel.send({
        content: "🐉 YouTube announcement test successful!",
        embeds: [embed]
      });

      await interaction.editReply(
        `✅ Test announcement successfully sent to ${channel}.`
      );

    } catch (error) {
      console.error("YouTube test command error:", error);

      if (interaction.deferred || interaction.replied) {
        await interaction.editReply(
          "❌ Failed to send test announcement. Check bot permissions and terminal logs."
        );
      } else {
        await interaction.reply({
          content: "❌ Something went wrong while testing YouTube announcements.",
          ephemeral: true
        });
      }
    }
  }
};
