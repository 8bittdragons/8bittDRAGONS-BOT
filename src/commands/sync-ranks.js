
"use strict";

const {
  SlashCommandBuilder,
  PermissionFlagsBits
} = require("discord.js");

const XP = require("../models/XP");
const { updateDragonRank } = require("../utils/rankRoleManager");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("sync-ranks")
    .setDescription("Synchronize Dragon rank roles with member XP.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });

    try {
      const guild = interaction.guild;

      if (!guild) {
        return interaction.editReply(
          "❌ This command can only be used inside a server."
        );
      }

      const botMember = guild.members.me;

      if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return interaction.editReply(
          "❌ The bot needs the Manage Roles permission."
        );
      }

      const rankRoleIds = [
        process.env.DRAGON_WARRIOR_ROLE_ID,
        process.env.DRAGON_ELITE_ROLE_ID,
        process.env.DRAGON_KING_ROLE_ID
      ];

      if (rankRoleIds.some(id => !id)) {
        return interaction.editReply(
          "❌ One or more Dragon rank role IDs are missing from .env."
        );
      }

      const records = await XP.find({
        guildId: guild.id,
        xp: { $gte: 2500 }
      }).sort({ xp: -1 }).lean();

      let updated = 0;
      let skipped = 0;

      for (const record of records) {
        try {
          const member = await guild.members.fetch(record.userId);

          const level = Math.floor(
            Math.sqrt(record.xp / 100)
          );

          await updateDragonRank(member, level);
          updated++;
        } catch (error) {
          skipped++;
          console.error(
            `Could not synchronize member ${record.userId}:`,
            error.message
          );
        }
      }

      await interaction.editReply(
        `🐉 **Dragon rank synchronization completed!**\n\n` +
        `✅ Members checked: **${records.length}**\n` +
        `🔄 Members processed: **${updated}**\n` +
        `⚠️ Members skipped: **${skipped}**\n\n` +
        `Existing XP rank roles have been synchronized.`
      );

    } catch (error) {
      console.error("Sync ranks error:", error);

      await interaction.editReply(
        "❌ Could not synchronize Dragon ranks. Check the terminal."
      );
    }
  }
};
