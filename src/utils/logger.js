
"use strict";

const { EmbedBuilder, PermissionFlagsBits } = require("discord.js");

/**
 * Sends a moderation log to the configured server-logs channel.
 *
 * @param {import("discord.js").Guild} guild
 * @param {Object} options
 * @param {string} options.title
 * @param {string} options.color
 * @param {Array<{name: string, value: string, inline?: boolean}>} options.fields
 * @param {string} [options.footer]
 */
async function logModeration(
    guild,
    {
        title,
        color = "#18C48F",
        fields = [],
        footer = "8BittDRAGONS Moderation"
    }
) {
    try {
        const channelId = process.env.LOG_CHANNEL_ID;

        if (!channelId) {
            console.error("Moderation logger: LOG_CHANNEL_ID is missing.");
            return false;
        }

        const channel = await guild.channels
            .fetch(channelId)
            .catch(() => null);

        if (!channel || !channel.isTextBased() || !channel.send) {
            console.error("Moderation logger: Log channel not found.");
            return false;
        }

        const botMember = await guild.members.fetchMe();
        const permissions = channel.permissionsFor(botMember);

        const requiredPermissions = [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.EmbedLinks
        ];

        if (!permissions?.has(requiredPermissions)) {
            console.error(
                "Moderation logger: Missing permissions in server-logs."
            );
            return false;
        }

        const safeFields = fields
            .filter(field => field?.name && field?.value !== undefined)
            .map(field => ({
                name: String(field.name).slice(0, 256),
                value: String(field.value).slice(0, 1024) || "Not provided",
                inline: Boolean(field.inline)
            }));

        const embed = new EmbedBuilder()
            .setColor(color)
            .setTitle(String(title || "Moderation Action").slice(0, 256))
            .addFields(safeFields.slice(0, 25))
            .setFooter({
                text: String(footer || "8BittDRAGONS Moderation").slice(0, 2048)
            })
            .setTimestamp();

        await channel.send({
            embeds: [embed],
            allowedMentions: { parse: [] }
        });

        return true;
    } catch (error) {
        console.error("Moderation logger error:", error);
        return false;
    }
}

module.exports = { logModeration };
