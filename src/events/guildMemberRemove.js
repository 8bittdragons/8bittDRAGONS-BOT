
const {
  Events,
  EmbedBuilder,
  PermissionFlagsBits
} = require("discord.js");

const Member = require("../models/Member");

module.exports = (client) => {
  client.on(Events.GuildMemberRemove, async (member) => {

    if (!member.guild) return;

    console.log(`📤 Member left: ${member.user.tag}`);

    // =====================================
    // 1. UPDATE MEMBER IN MONGODB
    // =====================================

    try {
      const updatedMember = await Member.findOneAndUpdate(
        {
          guildId: member.guild.id,
          userId: member.id
        },
        {
          $set: {
            username: member.user.username,
            leftAt: new Date(),
            isMember: false
          }
        },
        {
          new: true,
          upsert: false
        }
      );

      if (updatedMember) {
        console.log("✅ Member leave status updated in MongoDB");
      } else {
        console.log(
          "⚠️ Member record not found in MongoDB. No new record created."
        );
      }

    } catch (error) {
      console.error("❌ MongoDB Leave Update Error:", error);
    }

    // =====================================
    // 2. SEND MEMBER LEAVE LOG
    // =====================================

    try {
      const logChannelId = process.env.LOG_CHANNEL_ID;

      if (!logChannelId) {
        console.log("⚠️ LOG_CHANNEL_ID is not configured.");
        return;
      }

      const logChannel = await client.channels.fetch(
        logChannelId
      ).catch(() => null);

      if (
        !logChannel ||
        !logChannel.isTextBased() ||
        typeof logChannel.send !== "function"
      ) {
        console.error("❌ Server log channel not found!");
        return;
      }

      // Check bot permissions
      const botMember = await member.guild.members.fetchMe();

      const permissions = logChannel.permissionsFor(botMember);

      const requiredPermissions = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks
      ];

      if (
        !permissions ||
        !permissions.has(requiredPermissions)
      ) {
        console.error(
          "❌ Bot is missing permissions in #server-logs."
        );
        return;
      }

      // Build leave embed
      const leaveEmbed = new EmbedBuilder()
        .setColor("#E74C3C")
        .setTitle("📤 Member Left")
        .setDescription(
          `**${member.user.tag}** has left the 8BittDRAGONS community.`
        )
        .setThumbnail(
          member.user.displayAvatarURL({
            extension: "png",
            size: 256
          })
        )
        .addFields(
          {
            name: "👤 Member",
            value: member.user.tag,
            inline: true
          },
          {
            name: "🆔 User ID",
            value: member.id,
            inline: true
          },
          {
            name: "🌐 Remaining Members",
            value: `${member.guild.memberCount}`,
            inline: true
          }
        )
        .setFooter({
          text: "8BittDRAGONS Server Logs"
        })
        .setTimestamp();

      await logChannel.send({
        embeds: [leaveEmbed],
        allowedMentions: {
          parse: []
        }
      });

      console.log("✅ Member leave log sent successfully");

    } catch (error) {
      console.error("❌ Leave Log Error:", error);
    }

    console.log("🐉 Member Leave Event Completed");

  });
};
