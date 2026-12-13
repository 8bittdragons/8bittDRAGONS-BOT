
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("serverinfo")
    .setDescription("Display 8BittDRAGONS server information"),

  async execute(interaction) {
    const guild = interaction.guild;

    const embed = new EmbedBuilder()
      .setColor("#18C48F")
      .setTitle(`🐉 ${guild.name}`)
      .setThumbnail(guild.iconURL({ size: 256 }))
      .addFields(
        {
          name: "Server Owner",
          value: `<@${guild.ownerId}>`,
          inline: true
        },
        {
          name: "Members",
          value: `${guild.memberCount}`,
          inline: true
        },
        {
          name: "Channels",
          value: `${guild.channels.cache.size}`,
          inline: true
        },
        {
          name: "Roles",
          value: `${guild.roles.cache.size}`,
          inline: true
        },
        {
          name: "Created",
          value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:D>`,
          inline: true
        }
      )
      .setFooter({ text: "8BittDRAGONS Community" });

    await interaction.reply({ embeds: [embed] });
  }
};
