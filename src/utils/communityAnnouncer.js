
"use strict";

const {
  EmbedBuilder,
  PermissionFlagsBits
} = require("discord.js");

async function sendCommunityAnnouncement(guild, {
  title,
  description,
  color = "#18C48F",
  footer = "8BittDRAGONS Community",
  image = null
}) {
  try {
    const channelId = process.env.COMMUNITY_UPDATES_CHANNEL_ID;

    if (!channelId) {
      throw new Error("COMMUNITY_UPDATES_CHANNEL_ID is missing.");
    }

    const channel = await guild.channels.fetch(channelId).catch(() => null);

    if (!channel || !channel.isTextBased() || !channel.send) {
      throw new Error("Community updates channel was not found.");
    }

    const botMember = await guild.members.fetchMe();
    const permissions = channel.permissionsFor(botMember);

    if (!permissions?.has([
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks
    ])) {
      throw new Error("Bot lacks permission to send announcements.");
    }

    const embed = new EmbedBuilder()
      .setColor(color)
      .setTitle(title)
      .setDescription(description)
      .setFooter({ text: footer })
      .setTimestamp();

    if (image) {
      embed.setImage(image);
    }

    const message = await channel.send({
      embeds: [embed],
      allowedMentions: { parse: [] }
    });

    console.log(`📢 Community announcement sent: ${message.id}`);

    return message;

  } catch (error) {
    console.error("Community announcement error:", error);
    throw error;
  }
}

module.exports = {
  sendCommunityAnnouncement
};
