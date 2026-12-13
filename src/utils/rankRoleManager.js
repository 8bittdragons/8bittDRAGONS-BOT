
"use strict";

const { PermissionFlagsBits } = require("discord.js");
const {
  sendCommunityAnnouncement
} = require("./communityAnnouncer");

const RANK_ROLES = [
  {
    level: 5,
    envKey: "DRAGON_WARRIOR_ROLE_ID",
    name: "Dragon Warrior",
    emoji: "⚔️"
  },
  {
    level: 10,
    envKey: "DRAGON_ELITE_ROLE_ID",
    name: "Dragon Elite",
    emoji: "🔥"
  },
  {
    level: 20,
    envKey: "DRAGON_KING_ROLE_ID",
    name: "Dragon King",
    emoji: "👑"
  }
];

async function updateDragonRank(member, level) {
  try {
    if (!member || !member.guild || !member.user) return;

    const eligibleRank = [...RANK_ROLES]
      .reverse()
      .find(rank => level >= rank.level);

    if (!eligibleRank) return;

    const targetRoleId = process.env[eligibleRank.envKey];

    if (!targetRoleId) {
      console.error(
        `Missing environment variable: ${eligibleRank.envKey}`
      );
      return;
    }

    const guild = member.guild;

    // Fetch the bot's member information.
    const botMember = await guild.members.fetchMe();

    if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
      console.error("Bot is missing Manage Roles permission.");
      return;
    }

    // Fetch the target rank role.
    const targetRole = await guild.roles.fetch(targetRoleId);

    if (!targetRole) {
      console.error(`Role not found: ${eligibleRank.name}`);
      return;
    }

    // Check role hierarchy.
    if (targetRole.position >= botMember.roles.highest.position) {
      console.error(
        `Move the bot role above ${eligibleRank.name} in Discord role settings.`
      );
      return;
    }

    const rankRoleIds = RANK_ROLES
      .map(rank => process.env[rank.envKey])
      .filter(Boolean);

    const alreadyHasRank = member.roles.cache.has(targetRoleId);

    // Assign the new role before removing previous rank roles.
    if (!alreadyHasRank) {
      await member.roles.add(
        targetRole,
        `Reached Dragon Level ${eligibleRank.level}`
      );

      console.log(
        `🐉 ${member.user.username} unlocked ${eligibleRank.name}!`
      );
    }

    // Remove only previous XP rank roles.
    const oldRankRoles = member.roles.cache.filter(role =>
      rankRoleIds.includes(role.id) &&
      role.id !== targetRoleId
    );

    for (const role of oldRankRoles.values()) {
      try {
        await member.roles.remove(
          role,
          `Upgraded to ${eligibleRank.name}`
        );
      } catch (error) {
        console.error(
          `Could not remove previous rank ${role.name}:`,
          error.message
        );
      }
    }

    // Announce only when the new rank was actually assigned.
    if (!alreadyHasRank) {
      try {
        await sendCommunityAnnouncement(guild, {
          title: `${eligibleRank.emoji} New Dragon Rank Unlocked!`,
          description:
            `Congratulations <@${member.id}>!\n\n` +
            `You have unlocked **${eligibleRank.name}**!\n\n` +
            `🏆 **New Rank:** ${eligibleRank.name}\n` +
            `📊 **Dragon Level:** ${level}\n\n` +
            `Keep earning XP and climbing the Dragon ranks! 🐉`,
          color: "#18C48F",
          footer: "8BittDRAGONS • Dragon Rank System"
        });

        console.log(
          `📢 Rank announcement sent for ${member.user.username}.`
        );
      } catch (announcementError) {
        console.error(
          "Rank announcement failed:",
          announcementError.message
        );
      }
    }

  } catch (error) {
    console.error("Dragon rank update failed:", error);
  }
}

module.exports = {
  updateDragonRank
};
