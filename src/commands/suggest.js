
const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require("discord.js");

const Suggestion = require("../models/Suggestion");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("suggest")
    .setDescription("Submit an idea for the 8BittDRAGONS community.")
    .addStringOption(option =>
      option
        .setName("idea")
        .setDescription("Describe your suggestion.")
        .setRequired(true)
        .setMinLength(10)
        .setMaxLength(1000)
    ),

  async execute(interaction) {
    try {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      const suggestionText =
        interaction.options.getString("idea");

      const channelId = process.env.SUGGESTION_CHANNEL_ID;

      if (!channelId) {
        return interaction.editReply(
          "❌ SUGGESTION_CHANNEL_ID is missing from .env."
        );
      }

      const channel = await interaction.guild.channels
        .fetch(channelId)
        .catch(() => null);

      if (
        !channel ||
        !channel.isTextBased() ||
        typeof channel.send !== "function"
      ) {
        return interaction.editReply(
          "❌ Suggestion channel not found."
        );
      }

      const botMember =
        await interaction.guild.members.fetchMe();

      const permissions = channel.permissionsFor(botMember);

      if (
        !permissions ||
        !permissions.has([
          "ViewChannel",
          "SendMessages",
          "EmbedLinks"
        ])
      ) {
        return interaction.editReply(
          "❌ The bot needs View Channel, Send Messages and Embed Links permissions."
        );
      }

      const suggestion = await Suggestion.create({
        guildId: interaction.guild.id,
        channelId: channel.id,
        userId: interaction.user.id,
        username: interaction.user.username,
        suggestion: suggestionText,
        status: "pending",
        upvotes: [],
        downvotes: []
      });

      const embed = new EmbedBuilder()
        .setColor("#18C48F")
        .setTitle("💡 Community Suggestion")
        .setDescription(suggestionText)
        .addFields(
          {
            name: "👤 Submitted By",
            value: `${interaction.user}`,
            inline: true
          },
          {
            name: "📊 Status",
            value: "🟡 Pending Review",
            inline: true
          },
          {
            name: "🗳️ Votes",
            value: "👍 0 Upvotes | 👎 0 Downvotes"
          }
        )
        .setFooter({
          text: `Suggestion ID: ${suggestion._id}`
        })
        .setTimestamp();

      const buttons = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`suggest_upvote:${suggestion._id}`)
          .setLabel("Upvote")
          .setEmoji("👍")
          .setStyle(ButtonStyle.Success),

        new ButtonBuilder()
          .setCustomId(`suggest_downvote:${suggestion._id}`)
          .setLabel("Downvote")
          .setEmoji("👎")
          .setStyle(ButtonStyle.Danger)
      );

      try {
        const message = await channel.send({
          embeds: [embed],
          components: [buttons],
          allowedMentions: {
            parse: []
          }
        });

        suggestion.messageId = message.id;
        await suggestion.save();

      } catch (error) {
        await Suggestion.deleteOne({
          _id: suggestion._id
        });

        throw error;
      }

      await interaction.editReply(
        `✅ Your suggestion has been submitted in ${channel}!\n\nThank you for helping improve 8BittDRAGONS. 🐉`
      );

      console.log(
        `💡 Suggestion submitted by ${interaction.user.tag}`
      );

    } catch (error) {
      console.error("❌ Suggestion Command Error:", error);

      const message =
        "❌ Something went wrong while submitting your suggestion.";

      if (interaction.deferred || interaction.replied) {
        await interaction.editReply(message).catch(console.error);
      } else {
        await interaction.reply({
          content: message,
          flags: MessageFlags.Ephemeral
        }).catch(console.error);
      }
    }
  }
};
