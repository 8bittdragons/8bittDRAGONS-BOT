
"use strict";

const {
  SlashCommandBuilder,
  PermissionFlagsBits
} = require("discord.js");

const RANKS = {
  warrior: {
    name: "Dragon Warrior",
    envKey: "DRAGON_WARRIOR_ROLE_ID"
  },
  elite: {
    name: "Dragon Elite",
    envKey: "DRAGON_ELITE_ROLE_ID"
  },
  king: {
    name: "Dragon King",
    envKey: "DRAGON_KING_ROLE_ID"
  }
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName("test-rank")
    .setDescription("Temporarily test a Dragon rank role.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addUserOption(option =>
      option
        .setName("member")
        .setDescription("Member whose role you want to test.")
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName("rank")
        .setDescription("Select the Dragon rank to test.")
        .setRequired(true)
        .addChoices(
          { name: "Dragon Warrior", value: "warrior" },
          { name: "Dragon Elite", value: "elite" },
          { name: "Dragon King", value: "king" }
        )
    ),

  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });

    try {
      const selectedUser = interaction.options.getUser("member");
      const selectedRank = interaction.options.getString("rank");

      const rank = RANKS[selectedRank];

      if (!rank) {
        return interaction.editReply("❌ Invalid rank selected.");
      }

      const member = await interaction.guild.members.fetch(
        selectedUser.id
      );

      const botMember = interaction.guild.members.me;

      if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return interaction.editReply(
          "❌ The bot needs Manage Roles permission."
        );
      }

      const roleId = process.env[rank.envKey];

      if (!roleId) {
        return interaction.editReply(
          `❌ Missing ${rank.envKey} in your .env file.`
        );
      }

      const targetRole = await interaction.guild.roles.fetch(roleId);

      if (!targetRole) {
        return interaction.editReply(
          `❌ ${rank.name} role was not found.`
        );
      }

      if (targetRole.position >= botMember.roles.highest.position) {
        return interaction.editReply(
          "❌ Move the bot's role above the Dragon rank roles."
        );
      }

      const rankRoleIds = Object.values(RANKS)
        .map(item => process.env[item.envKey])
        .filter(Boolean);

      // Remove only other Dragon XP rank roles.
      for (const oldRoleId of rankRoleIds) {
        if (
          oldRoleId !== roleId &&
          member.roles.cache.has(oldRoleId)
        ) {
          await member.roles.remove(oldRoleId);
        }
      }

      await member.roles.add(targetRole);

      return interaction.editReply(
        `🐉 **Rank test successful!**\n\n` +
        `👤 Member: ${member.user.tag}\n` +
        `🏆 Tested role: **${rank.name}**\n\n` +
        `Your member's XP has not been changed.\n` +
        `Use /sync-ranks later to restore the role based on actual XP.`
      );

    } catch (error) {
      console.error("Test rank error:", error);

      return interaction.editReply(
        "❌ Could not test this rank. Check the terminal."
      );
    }
  }
};
