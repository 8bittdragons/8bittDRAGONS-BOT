
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("avatar")
    .setDescription("View a member's avatar")
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("Select a member")
        .setRequired(false)
    ),

  async execute(interaction) {
    const user = interaction.options.getUser("member") || interaction.user;

    const avatar = user.displayAvatarURL({
      size: 1024,
      extension: "png"
    });

    const embed = new EmbedBuilder()
      .setColor("#18C48F")
      .setTitle(`${user.username}'s Avatar`)
      .setImage(avatar);

    await interaction.reply({ embeds: [embed] });
  }
};
