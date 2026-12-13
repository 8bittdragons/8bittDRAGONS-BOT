
"use strict";

const {
  EmbedBuilder,
  PermissionFlagsBits
} = require("discord.js");

const JOIN_LIMIT = 8;
const JOIN_WINDOW = 15 * 1000;
const ALERT_COOLDOWN = 60 * 1000;
const RAID_MODE_DURATION = 5 * 60 * 1000;

const joinTracker = new Map();
const alertCooldown = new Map();
const raidMode = new Map();

module.exports = (client) => {
  client.on("guildMemberAdd", async (member) => {
    try {
      const guildId = member.guild.id;
      const now = Date.now();

      let joins = joinTracker.get(guildId) || [];

      joins = joins.filter(
        timestamp => now - timestamp <= JOIN_WINDOW
      );

      joins.push(now);
      joinTracker.set(guildId, joins);

      if (joins.length < JOIN_LIMIT) return;

      const lastAlert = alertCooldown.get(guildId) || 0;

      if (now - lastAlert < ALERT_COOLDOWN) return;

      alertCooldown.set(guildId, now);

      raidMode.set(guildId, {
        active: true,
        expiresAt: now + RAID_MODE_DURATION
      });

      await sendRaidAlert(
        member.guild,
        joins.length
      );

      console.warn(
        `🚨 Possible raid detected in ${member.guild.name}`
      );

      setTimeout(() => {
        const current = raidMode.get(guildId);

        if (current && current.expiresAt <= Date.now()) {
          raidMode.delete(guildId);
          console.log(`✅ Raid alert mode ended for ${guildId}`);
        }
      }, RAID_MODE_DURATION);

    } catch (error) {
      console.error("Raid protection error:", error);
    }
  });
};

async function sendRaidAlert(guild, joinCount) {
  const logChannelId = process.env.LOG_CHANNEL_ID;

  if (!logChannelId) return;

  try {
    const channel = await guild.channels.fetch(logChannelId);

    if (!channel || !channel.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setColor(0xE74C3C)
      .setTitle("🚨 Possible Server Raid Detected")
      .setDescription(
        `A sudden increase in new members was detected.\n\n` +
        `**Server:** ${guild.name}\n` +
        `**New joins:** ${joinCount}\n` +
        `**Detection window:** 15 seconds\n` +
        `**Alert mode:** 5 minutes\n\n` +
        "Staff should review recent joins and suspicious activity."
      )
      .setFooter({
        text: "8BittDRAGONS Raid Protection"
      })
      .setTimestamp();

    await channel.send({
      embeds: [embed]
    });

  } catch (error) {
    console.error("Raid alert logging failed:", error.message);
  }
}
