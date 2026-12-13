
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("userinfo")
    .setDescription("Display information about a server member")
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("Select a member")
        .setRequired(false)
    ),

  async execute(interaction) {
    const user = interaction.options.getUser("member") || interaction.user;

    const member = await interaction.guild.members.fetch(user.id).catch(() => null);

    const embed = new EmbedBuilder()
      .setColor("#8B5CF6")
      .setTitle(`👤 ${user.username}`)
      .setThumbnail(user.displayAvatarURL({ size: 256 }))
      .addFields(
        {
          name: "User ID",
          value: user.id,
          inline: false
        },
        {
          name: "Account Created",
          value: `<t:${Math.floor(user.createdTimestamp / 1000)}:D>`,
          inline: true
        },
        {
          name: "Joined Server",
          value: member
            ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:D>`
            : "Not available",
          inline: true
        },
        {
          name: "Server Nickname",
          value: member?.nickname || "None",
          inline: true
        }
      );

    await interaction.reply({ embeds: [embed] });
  }
};
