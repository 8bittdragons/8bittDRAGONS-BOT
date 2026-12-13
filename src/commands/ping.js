
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Check 8BittDRAGONS bot latency"),

  async execute(interaction) {
    const latency = Date.now() - interaction.createdTimestamp;

    const embed = new EmbedBuilder()
      .setColor("#18C48F")
      .setTitle("🐉 8BittDRAGONS Bot Status")
      .addFields(
        { name: "Bot Latency", value: `${latency}ms`, inline: true },
        {
          name: "API Latency",
          value: `${Math.round(interaction.client.ws.ping)}ms`,
          inline: true
        }
      )
      .setFooter({ text: "8BittDRAGONS Community" })
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
  }
};
