
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("help")
    .setDescription("Show all available bot commands"),

  async execute(interaction) {
    const embed = new EmbedBuilder()
      .setColor("#8B5CF6")
      .setTitle("🐉 8BittDRAGONS Command Center")
      .setDescription("Here are the available commands.")
      .addFields(
        {
          name: "⚙️ General Commands",
          value: [
            "`/ping` - Check bot latency",
            "`/help` - Show commands",
            "`/serverinfo` - Server information",
            "`/userinfo` - Member information",
            "`/avatar` - View member avatar"
          ].join("\n")
        }
      )
      .setFooter({ text: "More features coming soon!" })
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
  }
};
