
"use strict";

const CommunityMilestone = require("../models/CommunityMilestone");
const {
  sendCommunityAnnouncement
} = require("./communityAnnouncer");

const MILESTONES = [100, 250, 500, 1000, 2500, 5000];

async function checkCommunityMilestones(guild) {
  try {
    const memberCount = guild.memberCount;

    for (const milestone of MILESTONES) {
      if (memberCount !== milestone) continue;

      const alreadyAnnounced = await CommunityMilestone.exists({
        guildId: guild.id,
        milestone
      });

      if (alreadyAnnounced) continue;

      // Reserve this milestone atomically so simultaneous
      // member joins cannot announce it more than once.
      try {
        await CommunityMilestone.create({
          guildId: guild.id,
          milestone
        });
      } catch (error) {
        if (error.code === 11000) continue;
        throw error;
      }

      try {
        await sendCommunityAnnouncement(guild, {
          title: `🐉 ${milestone.toLocaleString()} Dragon Members!`,
          description:
            `Our 8BittDRAGONS community has reached **${milestone.toLocaleString()} members!**\n\n` +
            "Thank you for being part of this growing community. " +
            "Let's keep gaming, creating and growing together!\n\n" +
            "🔥 Stay active. Stay legendary."
        });
      } catch (error) {
        // Allow a future join event to retry if announcement fails.
        await CommunityMilestone.deleteOne({
          guildId: guild.id,
          milestone
        });

        throw error;
      }
    }
  } catch (error) {
    console.error("Community milestone check failed:", error);
  }
}

module.exports = { checkCommunityMilestones };
