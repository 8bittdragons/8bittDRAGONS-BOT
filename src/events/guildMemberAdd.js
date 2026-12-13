
"use strict";

const {
  Events,
  EmbedBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType
} = require("discord.js");

const Member = require("../models/Member");

const {
  checkCommunityMilestones
} = require("../utils/communityMilestones");

// =====================================
// ONBOARDING CHANNEL BUTTONS
// =====================================

async function getOnboardingButtons(guild) {
  const channelConfig = [
    {
      envKey: "RULES_CHANNEL_ID",
      name: "rules",
      label: "📜 Read Rules"
    },
    {
      envKey: "ROLES_CHANNEL_ID",
      name: "roles",
      label: "🎮 Choose Roles"
    },
    {
      envKey: "INTRODUCTIONS_CHANNEL_ID",
      name: "introductions",
      label: "👋 Introduce Yourself"
    }
  ];

  const buttons = [];
  let cachedChannels = null;

  for (const config of channelConfig) {
    let channel = null;
    const configuredId = process.env[config.envKey];

    // Prefer configured channel ID.
    if (configuredId) {
      channel = await guild.channels
        .fetch(configuredId)
        .catch(() => null);
    }

    // Fallback: search existing text channels by name.
    if (!channel) {
      if (!cachedChannels) {
        cachedChannels = await guild.channels.fetch();
      }

      channel = cachedChannels.find(item => {
        if (
          !item ||
          ![
            ChannelType.GuildText,
            ChannelType.GuildAnnouncement
          ].includes(item.type)
        ) {
          return false;
        }

        const normalizedName = item.name
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "");

        return (
          normalizedName === config.name ||
          normalizedName.endsWith(config.name)
        );
      }) || null;
    }

    if (
      channel &&
      [
        ChannelType.GuildText,
        ChannelType.GuildAnnouncement
      ].includes(channel.type)
    ) {
      buttons.push(
        new ButtonBuilder()
          .setLabel(config.label)
          .setStyle(ButtonStyle.Link)
          .setURL(
            `https://discord.com/channels/${guild.id}/${channel.id}`
          )
      );
    } else {
      console.warn(
        `⚠️ Onboarding channel not found: ${config.name} (${config.envKey})`
      );
    }
  }

  if (buttons.length === 0) return [];

  return [
    new ActionRowBuilder().addComponents(buttons)
  ];
}

// =====================================
// EVENT
// =====================================

module.exports = client => {
  client.on(Events.GuildMemberAdd, async member => {
    console.log(`🐉 New member joined: ${member.user.tag}`);

    // =====================================
    // 1. SAVE MEMBER IN MONGODB
    // =====================================

    try {
      await Member.findOneAndUpdate(
        {
          guildId: member.guild.id,
          userId: member.id
        },
        [
          {
            $set: {
              guildId: member.guild.id,
              userId: member.id,
              username: member.user.username,
              accountCreatedAt: member.user.createdAt,
              joinedAt: member.joinedAt || new Date(),
              leftAt: null,
              isMember: true,
              joinCount: {
                $add: [
                  { $ifNull: ["$joinCount", 0] },
                  1
                ]
              }
            }
          }
        ],
        {
          upsert: true,
          new: true
        }
      );

      console.log("✅ Member saved in MongoDB");
    } catch (error) {
      console.error("❌ MongoDB Member Save Error:", error);
    }

    // =====================================
    // 2. AUTOMATIC ROLE ASSIGNMENT
    // =====================================

    try {
      const roleId = process.env.AUTO_ROLE_ID;

      if (!roleId) {
        console.warn("⚠️ AUTO_ROLE_ID is not configured.");
      } else {
        const role = await member.guild.roles
          .fetch(roleId)
          .catch(() => null);

        const botMember = await member.guild.members.fetchMe();

        if (!role) {
          console.error("❌ Auto role not found.");
        } else if (role.managed) {
          console.error("❌ Cannot assign a managed role.");
        } else if (
          !botMember.permissions.has(
            PermissionFlagsBits.ManageRoles
          )
        ) {
          console.error("❌ Bot is missing Manage Roles permission.");
        } else if (
          role.position >= botMember.roles.highest.position
        ) {
          console.error(
            "❌ Bot role must be above the Dragon Recruit role."
          );
        } else {
          await member.roles.add(
            role,
            "Automatic Dragon Recruit role"
          );

          console.log(`✅ Assigned role: ${role.name}`);
        }
      }
    } catch (error) {
      console.error("❌ Auto Role Assignment Error:", error);
    }

    // =====================================
    // 3. CREATE ONBOARDING BUTTONS
    // =====================================

    let onboardingButtons = [];

    try {
      onboardingButtons = await getOnboardingButtons(member.guild);
    } catch (error) {
      console.error("❌ Onboarding Button Error:", error);
    }

    // =====================================
    // 4. SEND WELCOME MESSAGE
    // =====================================

    try {
      const welcomeChannelId = process.env.WELCOME_CHANNEL_ID;

      if (!welcomeChannelId) {
        console.warn("⚠️ WELCOME_CHANNEL_ID is not configured.");
      } else {
        const welcomeChannel = await client.channels
          .fetch(welcomeChannelId)
          .catch(() => null);

        if (
          !welcomeChannel ||
          !welcomeChannel.isTextBased() ||
          typeof welcomeChannel.send !== "function"
        ) {
          console.error("❌ Welcome channel not found.");
        } else {
          const botMember = await member.guild.members.fetchMe();

          const permissions =
            welcomeChannel.permissionsFor(botMember);

          const canSend = permissions?.has([
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.EmbedLinks
          ]);

          if (!canSend) {
            console.error("❌ Missing permissions in #welcome.");
          } else {
            const welcomeEmbed = new EmbedBuilder()
              .setColor("#18C48F")
              .setTitle("🐉 Welcome to 8BittDRAGONS!")
              .setDescription(
                `Welcome ${member}!\n\n` +
                "🔥 You have entered the Dragon Realm!\n\n" +
                "**Start your journey:**\n\n" +
                "📜 Read our community rules.\n" +
                "🎮 Choose your gaming interests.\n" +
                "👋 Introduce yourself to the community.\n\n" +
                "**Your journey starts now. Rise with the Dragons!**"
              )
              .setThumbnail(
                member.user.displayAvatarURL({
                  extension: "png",
                  size: 256
                })
              )
              .addFields(
                {
                  name: "👤 New Member",
                  value: member.user.tag,
                  inline: true
                },
                {
                  name: "🌐 Total Members",
                  value: `${member.guild.memberCount}`,
                  inline: true
                }
              )
              .setFooter({
                text: "8BittDRAGONS • Community"
              })
              .setTimestamp();

            await welcomeChannel.send({
              embeds: [welcomeEmbed],
              components: onboardingButtons,
              allowedMentions: {
                users: [member.id]
              }
            });

            console.log("✅ Welcome message sent.");
          }
        }
      }
    } catch (error) {
      console.error("❌ Welcome Message Error:", error);
    }

    // =====================================
    // 5. SEND PRIVATE WELCOME DM
    // =====================================

    try {
      const dmEmbed = new EmbedBuilder()
        .setColor("#18C48F")
        .setTitle("🐉 Welcome to 8BittDRAGONS!")
        .setDescription(
          `Hey ${member.user.username}!\n\n` +
          "Welcome to the Dragon Realm! 🔥\n\n" +
          "We're glad to have you in our gaming community.\n\n" +
          "**Here's how to get started:**\n\n" +
          "📜 Read the server rules.\n" +
          "🎮 Select your gaming roles.\n" +
          "👋 Introduce yourself.\n" +
          "💬 Join conversations and meet other Dragons.\n\n" +
          "**Have fun and enjoy your stay!**"
        )
        .setThumbnail(
          member.guild.iconURL({
            extension: "png",
            size: 256
          }) || member.user.displayAvatarURL()
        )
        .setFooter({
          text: "8BittDRAGONS Community"
        })
        .setTimestamp();

      await member.send({
        embeds: [dmEmbed],
        components: onboardingButtons
      });

      console.log("✅ Welcome DM sent successfully.");
    } catch (error) {
      console.log(
        `⚠️ Could not DM ${member.user.tag}. Their DMs may be disabled.`
      );
    }

    // =====================================
    // 6. SEND JOIN LOG
    // =====================================

    try {
      const logChannelId = process.env.LOG_CHANNEL_ID;

      if (!logChannelId) {
        console.warn("⚠️ LOG_CHANNEL_ID is not configured.");
      } else {
        const logChannel = await client.channels
          .fetch(logChannelId)
          .catch(() => null);

        if (
          !logChannel ||
          !logChannel.isTextBased() ||
          typeof logChannel.send !== "function"
        ) {
          console.error("❌ Server log channel not found.");
        } else {
          const botMember = await member.guild.members.fetchMe();

          const permissions =
            logChannel.permissionsFor(botMember);

          const canSend = permissions?.has([
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.EmbedLinks
          ]);

          if (!canSend) {
            console.error("❌ Missing permissions in #server-logs.");
          } else {
            const logEmbed = new EmbedBuilder()
              .setColor("#18C48F")
              .setTitle("📥 Member Joined")
              .setThumbnail(
                member.user.displayAvatarURL()
              )
              .addFields(
                {
                  name: "👤 Member",
                  value: `${member.user.tag} (${member.id})`
                },
                {
                  name: "📅 Account Created",
                  value: `<t:${Math.floor(
                    member.user.createdTimestamp / 1000
                  )}:R>`
                },
                {
                  name: "🌐 Total Members",
                  value: `${member.guild.memberCount}`
                }
              )
              .setFooter({
                text: "8BittDRAGONS Server Logs"
              })
              .setTimestamp();

            await logChannel.send({
              embeds: [logEmbed],
              allowedMentions: {
                parse: []
              }
            });

            console.log("✅ Join log sent successfully.");
          }
        }
      }
    } catch (error) {
      console.error("❌ Join Log Error:", error);
    }

    // =====================================
    // 7. CHECK COMMUNITY MILESTONES
    // =====================================

    try {
      await checkCommunityMilestones(member.guild);
      console.log("✅ Community milestone check completed.");
    } catch (error) {
      console.error("❌ Community Milestone Error:", error);
    }

    console.log("🐉 Member Join Event Completed.");
  });
};
