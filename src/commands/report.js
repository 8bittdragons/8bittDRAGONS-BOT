
"use strict";

const {
    SlashCommandBuilder,
    EmbedBuilder,
    PermissionFlagsBits,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    MessageFlags
} = require("discord.js");

const Report = require("../models/Report");

module.exports = {
    data: new SlashCommandBuilder()
        .setName("report")
        .setDescription("Report a member to the server staff.")

        .addUserOption(option =>
            option
                .setName("member")
                .setDescription("Select the member you want to report.")
                .setRequired(true)
        )

        .addStringOption(option =>
            option
                .setName("reason")
                .setDescription("Explain why you are reporting this member.")
                .setRequired(true)
                .setMaxLength(1000)
        )

        .addAttachmentOption(option =>
            option
                .setName("evidence")
                .setDescription("Optional screenshot or evidence.")
                .setRequired(false)
        ),

    async execute(interaction) {
        await interaction.deferReply({
            flags: MessageFlags.Ephemeral
        });

        let report = null;
        let reportMessage = null;

        try {
            // =====================================
            // 1. VALIDATE SERVER
            // =====================================

            if (!interaction.inGuild()) {
                return interaction.editReply(
                    "❌ This command can only be used inside the server."
                );
            }

            const guild = interaction.guild;

            // =====================================
            // 2. GET COMMAND OPTIONS
            // =====================================

            const reportedUser = interaction.options.getUser("member");
            const reason = interaction.options.getString("reason")?.trim();
            const evidence = interaction.options.getAttachment("evidence");

            if (!reportedUser) {
                return interaction.editReply(
                    "❌ Please select a member to report."
                );
            }

            if (reportedUser.id === interaction.user.id) {
                return interaction.editReply(
                    "❌ You cannot report yourself."
                );
            }

            if (reportedUser.bot) {
                return interaction.editReply(
                    "❌ You cannot report a bot."
                );
            }

            if (!reason || reason.length < 5) {
                return interaction.editReply(
                    "❌ Please provide a meaningful reason of at least 5 characters."
                );
            }

            // Confirm that the reported user belongs to this server.
            const reportedMember = await guild.members
                .fetch(reportedUser.id)
                .catch(() => null);

            if (!reportedMember) {
                return interaction.editReply(
                    "❌ The selected user is not a member of this server."
                );
            }

            // =====================================
            // 3. VALIDATE REPORTS CHANNEL
            // =====================================

            const channelId = process.env.REPORTS_CHANNEL_ID;

            if (!channelId) {
                return interaction.editReply(
                    "❌ REPORTS_CHANNEL_ID is missing from your .env file."
                );
            }

            const channel = await guild.channels
                .fetch(channelId)
                .catch(() => null);

            if (
                !channel ||
                !channel.isTextBased() ||
                typeof channel.send !== "function"
            ) {
                return interaction.editReply(
                    "❌ The configured reports channel was not found."
                );
            }

            const botMember = await guild.members.fetchMe();
            const permissions = channel.permissionsFor(botMember);

            const requiredPermissions = [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.EmbedLinks
            ];

            if (!permissions?.has(requiredPermissions)) {
                return interaction.editReply(
                    "❌ I need View Channel, Send Messages and Embed Links permissions in #reports."
                );
            }

            // =====================================
            // 4. SAVE REPORT IN MONGODB
            // =====================================

            report = await Report.create({
                guildId: guild.id,
                reporterId: interaction.user.id,
                reporterUsername: interaction.user.tag,
                reportedUserId: reportedUser.id,
                reportedUsername: reportedUser.tag,
                reason,
                evidenceUrl: evidence?.url || null,
                status: "pending"
            });

            // =====================================
            // 5. CREATE REPORT EMBED
            // =====================================

            const embed = new EmbedBuilder()
                .setColor("#E67E22")
                .setTitle("🚨 New Member Report")
                .setDescription(
                    "A new report has been submitted for staff review."
                )
                .addFields(
                    {
                        name: "👤 Reported Member",
                        value: `${reportedUser.tag}\nID: ${reportedUser.id}`,
                        inline: true
                    },
                    {
                        name: "📝 Reported By",
                        value: `${interaction.user.tag}\nID: ${interaction.user.id}`,
                        inline: true
                    },
                    {
                        name: "📋 Reason",
                        value: reason.slice(0, 1024),
                        inline: false
                    },
                    {
                        name: "📌 Status",
                        value: "🟡 Pending",
                        inline: true
                    },
                    {
                        name: "🆔 Report ID",
                        value: `\`${report._id}\``,
                        inline: true
                    }
                )
                .setFooter({
                    text: "8BittDRAGONS Report System"
                })
                .setTimestamp();

            if (evidence?.url) {
                embed.addFields({
                    name: "📎 Evidence",
                    value: evidence.url.slice(0, 1024),
                    inline: false
                });
            }

            // =====================================
            // 6. CREATE STAFF MANAGEMENT BUTTONS
            // =====================================

            const reportButtons = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`report_claim:${report._id}`)
                    .setLabel("Claim")
                    .setEmoji("🙋")
                    .setStyle(ButtonStyle.Primary),

                new ButtonBuilder()
                    .setCustomId(`report_resolve:${report._id}`)
                    .setLabel("Resolve")
                    .setEmoji("✅")
                    .setStyle(ButtonStyle.Success),

                new ButtonBuilder()
                    .setCustomId(`report_reject:${report._id}`)
                    .setLabel("Reject")
                    .setEmoji("❌")
                    .setStyle(ButtonStyle.Danger)
            );

            // =====================================
            // 7. SEND REPORT TO DISCORD
            // =====================================

            reportMessage = await channel.send({
                embeds: [embed],
                components: [reportButtons],
                allowedMentions: {
                    parse: []
                }
            });

            // =====================================
            // 8. SAVE DISCORD MESSAGE DETAILS
            // =====================================

            report.reportChannelId = channel.id;
            report.reportMessageId = reportMessage.id;

            await report.save();

            // =====================================
            // 9. CONFIRM TO REPORTER
            // =====================================

            return interaction.editReply(
                "✅ **Your report has been submitted successfully!**\n\n" +
                `🆔 Report ID: \`${report._id}\`\n` +
                "📌 Status: Pending\n\n" +
                "Our staff team will review your report. " +
                "Thank you for helping keep 8BittDRAGONS safe!"
            );

        } catch (error) {
            console.error("Report command error:", error);

            // Clean up a partially created report if submission failed.
            if (reportMessage) {
                await reportMessage.delete().catch(deleteError => {
                    console.error("Report message cleanup error:", deleteError);
                });
            }

            if (report?._id) {
                await Report.findByIdAndDelete(report._id).catch(dbError => {
                    console.error("Report database cleanup error:", dbError);
                });
            }

            return interaction.editReply(
                "❌ Something went wrong while submitting your report. Please try again later."
            ).catch(() => { });
        }
    }
};
