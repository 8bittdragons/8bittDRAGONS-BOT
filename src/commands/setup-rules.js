
"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits
} = require("discord.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("setup-rules")
    .setDescription("Post the 8BittDRAGONS server rules and verification button.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    try {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({
          content: "❌ You need Manage Server permission to use this command.",
          ephemeral: true
        });
      }

      const rulesEmbed = new EmbedBuilder()
        .setColor(0x18C48F)
        .setTitle("🐉 8BittDRAGONS — Server Rules")
        .setDescription(
          "Welcome to **8BittDRAGONS!**\n\n" +
          "Before entering the Dragon Community, please read and follow these rules."
        )
        .addFields(
          {
            name: "1️⃣ Respect Everyone",
            value: "Treat all members with respect. No harassment, hate speech, bullying or personal attacks."
          },
          {
            name: "2️⃣ No Spam or Self-Promotion",
            value: "Avoid spam, excessive messages, unwanted advertisements and unauthorized promotions."
          },
          {
            name: "3️⃣ Keep It Safe",
            value: "Never share suspicious links, scams, malware, personal information or account credentials."
          },
          {
            name: "4️⃣ Gaming Community",
            value: "Play fair, avoid cheating, and respect teammates and opponents."
          },
          {
            name: "5️⃣ Use the Correct Channels",
            value: "Keep discussions, gaming clips, memes and announcements in their appropriate channels."
          },
          {
            name: "6️⃣ Follow Staff Instructions",
            value: "Respect moderators and follow reasonable moderation instructions."
          },
          {
            name: "7️⃣ No Illegal or Harmful Content",
            value: "Do not share illegal content, threats or content that puts other members at risk."
          },
          {
            name: "8️⃣ Enjoy the Community",
            value: "Help us maintain a friendly, safe and enjoyable gaming community!"
          }
        )
        .addFields({
          name: "✅ Verification",
          value:
            "By clicking **Accept Rules**, you confirm that you have read and agree to follow these rules.\n\n" +
            "You will receive the **✅ Verified** role."
        })
        .setFooter({
          text: "8BittDRAGONS • Respect the community. Enjoy the game."
        })
        .setTimestamp();

      const acceptButton = new ButtonBuilder()
        .setCustomId("accept_rules")
        .setLabel("Accept Rules")
        .setEmoji("✅")
        .setStyle(ButtonStyle.Success);

      const row = new ActionRowBuilder().addComponents(acceptButton);

      await interaction.channel.send({
        embeds: [rulesEmbed],
        components: [row]
      });

      await interaction.reply({
        content: "✅ Rules message successfully posted in this channel!",
        ephemeral: true
      });

    } catch (error) {
      console.error("Setup Rules Error:", error);

      const reply = {
        content: "❌ Could not post the rules message. Check the bot's channel permissions.",
        ephemeral: true
      };

      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(reply).catch(console.error);
      } else {
        await interaction.reply(reply).catch(console.error);
      }
    }
  }
};
