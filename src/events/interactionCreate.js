
"use strict";

const {
  Events,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  AttachmentBuilder
} = require("discord.js");

const Member = require("../models/Member");
const Ticket = require("../models/Ticket");
const Suggestion = require("../models/Suggestion");
const Report = require("../models/Report");

const { generateTranscript } = require("../utils/ticketTranscript");
const { getNextTicketNumber } = require("../utils/ticketNumber");

const TICKET_CATEGORIES = {
  member_report: {
    label: "Member Report",
    emoji: "🛡️"
  },
  general_support: {
    label: "General Support",
    emoji: "💬"
  },
  technical_issue: {
    label: "Technical Issue",
    emoji: "🐛"
  },
  staff_assistance: {
    label: "Staff Assistance",
    emoji: "👑"
  }
};

// =====================================
// STAFF HELPERS
// =====================================

function getStaffRoleIds() {
  return (process.env.TICKET_STAFF_ROLE_IDS || "")
    .split(",")
    .map(id => id.trim())
    .filter(Boolean);
}

function isTicketStaff(member) {
  if (!member) return false;

  const staffRoleIds = getStaffRoleIds();

  return (
    member.id === member.guild.ownerId ||
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.roles.cache.some(role => staffRoleIds.includes(role.id))
  );
}

async function sendTicketLog(guild, embed, extra = {}) {
  try {
    const logChannelId = process.env.LOG_CHANNEL_ID;

    if (!logChannelId) {
      console.warn("LOG_CHANNEL_ID is not configured.");
      return false;
    }

    const logChannel = await guild.channels
      .fetch(logChannelId)
      .catch(() => null);

    if (
      !logChannel ||
      !logChannel.isTextBased() ||
      typeof logChannel.send !== "function"
    ) {
      console.warn("Log channel is unavailable.");
      return false;
    }

    const botMember = await guild.members.fetchMe();
    const permissions = logChannel.permissionsFor(botMember);

    if (!permissions?.has([
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks
    ])) {
      console.warn("Bot lacks permissions to send logs.");
      return false;
    }

    await logChannel.send({
      embeds: [embed],
      allowedMentions: { parse: [] },
      ...extra
    });

    return true;
  } catch (error) {
    console.error("Log sending error:", error);
    return false;
  }
}

function getTicketButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticket_claim")
      .setLabel("Claim Ticket")
      .setEmoji("🙋")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("ticket_close")
      .setLabel("Close Ticket")
      .setEmoji("🔒")
      .setStyle(ButtonStyle.Danger)
  );
}

// =====================================
// MAIN INTERACTION HANDLER
// =====================================

module.exports = client => {
  client.on(Events.InteractionCreate, async interaction => {

    // =====================================
    // VALORANT SHOP: CUSTOMER FORM + ORDER WORKFLOW
    // =====================================

    // Step 1: Buy Now opens a product-specific modal.
    if (interaction.isButton() && interaction.customId.startsWith("shop_buy:")) {
      try {
        if (!interaction.guild) {
          return interaction.reply({ content: "Shop orders must be placed inside the server.", flags: MessageFlags.Ephemeral });
        }

        const ShopProduct = require("../models/ShopProduct");
        const productId = interaction.customId.slice("shop_buy:".length);
        const product = await ShopProduct.findOne({ _id: productId, active: true }).lean();
        if (!product) {
          return interaction.reply({ content: "This product is no longer available.", flags: MessageFlags.Ephemeral });
        }

        const modal = new ModalBuilder()
          .setCustomId(`shop_order_form:${product._id}`)
          .setTitle(product.type === "vp_topup" ? "Valorant VP Order Details" : "Gift Card Order Details");

        if (product.type === "vp_topup") {
          const riotId = new TextInputBuilder()
            .setCustomId("riot_id")
            .setLabel("Riot ID (name only)")
            .setPlaceholder("Example: DragonPlayer")
            .setStyle(TextInputStyle.Short)
            .setMinLength(2).setMaxLength(32).setRequired(true);
          const tagline = new TextInputBuilder()
            .setCustomId("riot_tagline")
            .setLabel("Riot tagline (without #)")
            .setPlaceholder("Example: 1234")
            .setStyle(TextInputStyle.Short)
            .setMinLength(1).setMaxLength(8).setRequired(true);
          modal.addComponents(
            new ActionRowBuilder().addComponents(riotId),
            new ActionRowBuilder().addComponents(tagline)
          );
        } else {
          const region = new TextInputBuilder()
            .setCustomId("gift_region")
            .setLabel("Gift card region")
            .setPlaceholder("Example: India")
            .setStyle(TextInputStyle.Short)
            .setMinLength(2).setMaxLength(40).setRequired(true);
          const email = new TextInputBuilder()
            .setCustomId("delivery_email")
            .setLabel("Delivery email")
            .setPlaceholder("name@example.com")
            .setStyle(TextInputStyle.Short)
            .setMinLength(5).setMaxLength(100).setRequired(true);
          modal.addComponents(
            new ActionRowBuilder().addComponents(region),
            new ActionRowBuilder().addComponents(email)
          );
        }

        return interaction.showModal(modal);
      } catch (error) {
        console.error("Shop product form error:", error);
        if (interaction.replied || interaction.deferred) {
          return interaction.followUp({ content: "Could not open the order form. Please try again.", flags: MessageFlags.Ephemeral }).catch(() => null);
        }
        return interaction.reply({ content: "Could not open the order form. Please try again.", flags: MessageFlags.Ephemeral }).catch(() => null);
      }
    }

    // Step 2: Validate form, create MongoDB order first, then create the private channel.
    if (interaction.isModalSubmit() && interaction.customId.startsWith("shop_order_form:")) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const ShopProduct = require("../models/ShopProduct");
      const ShopOrder = require("../models/ShopOrder");
      let createdChannel = null;
      let createdOrder = null;

      try {
        if (!interaction.guild) return interaction.editReply("Orders can only be submitted inside the server.");
        const productId = interaction.customId.slice("shop_order_form:".length);
        const product = await ShopProduct.findOne({ _id: productId, active: true });
        if (!product) return interaction.editReply("This product is no longer available. Please return to the shop.");

        const details = {};
        if (product.type === "vp_topup") {
          const riotId = interaction.fields.getTextInputValue("riot_id").trim();
          const tagline = interaction.fields.getTextInputValue("riot_tagline").trim().replace(/^#/, "");
          if (!/^[\p{L}\p{N} _.-]{2,32}$/u.test(riotId) || !/^[\p{L}\p{N}]{1,8}$/u.test(tagline)) {
            return interaction.editReply("Please enter a valid Riot ID and tagline. Do not include your password or OTP.");
          }
          details.riotId = riotId;
          details.riotTagline = tagline;
        } else {
          const region = interaction.fields.getTextInputValue("gift_region").trim();
          const email = interaction.fields.getTextInputValue("delivery_email").trim();
          if (region.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return interaction.editReply("Please enter a valid gift-card region and email address.");
          }
          details.giftCardRegion = region;
          details.deliveryEmail = email;
        }

        const staffRoleIds = [process.env.SHOP_STAFF_ROLE_ID, process.env.ADMIN_ROLE_ID].filter(Boolean);
        const missingRoles = [];
        for (const id of staffRoleIds) {
          const role = await interaction.guild.roles.fetch(id).catch(() => null);
          if (!role) missingRoles.push(id);
        }
        if (missingRoles.length) {
          return interaction.editReply("Shop staff role configuration is invalid. Please contact an administrator.");
        }

        const crypto = require("node:crypto");
        const orderNumber = `8BD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
        createdOrder = await ShopOrder.create({
          orderNumber,
          guildId: interaction.guildId,
          userId: interaction.user.id,
          username: interaction.user.tag,
          productId: product._id,
          productName: product.name,
          productType: product.type,
          amount: product.price,
          region: product.type === "gift_card" ? details.giftCardRegion : product.region,
          customerDetails: details,
          status: "requested",
          statusHistory: [{ status: "requested", changedBy: interaction.user.id, note: "Customer submitted order form." }]
        });

        const botMember = await interaction.guild.members.fetchMe();
        if (!botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
          throw new Error("Bot is missing Manage Channels permission.");
        }

        const permissionOverwrites = [
          { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
          { id: interaction.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.EmbedLinks] },
          ...staffRoleIds.map(id => ({ id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.EmbedLinks] }))
        ];

        createdChannel = await interaction.guild.channels.create({
          name: `order-${orderNumber.toLowerCase()}`,
          type: ChannelType.GuildText,
          topic: `8BittDRAGONS order ${orderNumber} • customer ${interaction.user.id}`,
          permissionOverwrites,
          reason: `Shop order ${orderNumber} created by ${interaction.user.tag}`
        });

        createdOrder.orderChannelId = createdChannel.id;
        await createdOrder.save();

        const customerDetailsText = product.type === "vp_topup"
          ? `Riot ID: **${details.riotId}#${details.riotTagline}**`
          : `Gift-card region: **${details.giftCardRegion}**\nDelivery email: **${details.deliveryEmail}**`;
        const orderEmbed = new EmbedBuilder()
          .setColor(0xE94B4B)
          .setTitle(`🛒 Valorant Order • ${orderNumber}`)
          .setDescription(`Customer: <@${interaction.user.id}>\nProduct: **${product.name}**\nType: **${product.type === "vp_topup" ? "VP Top-up" : "Gift Card"}**\nAmount: **₹${Number(product.price).toFixed(2)}**\nProduct region: **${product.region || "Not specified"}**\nStatus: **🟡 Requested**`)
          .addFields({ name: "Customer details (private)", value: customerDetailsText })
          .setFooter({ text: "Never share account passwords or OTPs. Payment is not confirmed by this order." })
          .setTimestamp();

        const staffButtons = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`shop_order:accept:${createdOrder._id}`).setLabel("Accept / Request Payment").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`shop_order:cancel:${createdOrder._id}`).setLabel("Cancel").setStyle(ButtonStyle.Danger)
        );
        await createdChannel.send({
          content: `<@${interaction.user.id}> ${staffRoleIds.map(id => `<@&${id}>`).join(" ")}`,
          embeds: [orderEmbed],
          components: [staffButtons],
          allowedMentions: { users: [interaction.user.id], roles: staffRoleIds }
        });

        return interaction.editReply(`✅ Order **${orderNumber}** created. Continue in ${createdChannel}. Shop Staff will confirm availability and send payment instructions.`);
      } catch (error) {
        console.error("Shop order creation error:", error);
        if (createdOrder?._id) await require("../models/ShopOrder").deleteOne({ _id: createdOrder._id }).catch(() => null);
        if (createdChannel) await createdChannel.delete("Rolling back incomplete shop order").catch(() => null);
        return interaction.editReply("❌ Could not complete your order. No payment has been taken. Please contact Purchase Support.").catch(() => null);
      }
    }

    // Step 3: Staff controls. Paid status can ONLY be set by a verified payment webhook.
    if (interaction.isButton() && interaction.customId.startsWith("shop_order:")) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        if (!interaction.guild) return interaction.editReply("This action is only available inside the server.");
        const staffIds = [process.env.SHOP_STAFF_ROLE_ID, process.env.ADMIN_ROLE_ID].filter(Boolean);
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const isStaff = member.id === interaction.guild.ownerId || member.permissions.has(PermissionFlagsBits.Administrator) || member.roles.cache.some(role => staffIds.includes(role.id));
        if (!isStaff) return interaction.editReply("❌ Only Shop Staff or Admin can manage orders.");

        const [, action, orderId] = interaction.customId.split(":");
        const ShopOrder = require("../models/ShopOrder");
        const order = await ShopOrder.findOne({ _id: orderId, guildId: interaction.guildId });
        if (!order) return interaction.editReply("Order not found.");

        const transitions = {
          accept: { from: ["requested"], to: "awaiting_payment", note: "Staff accepted order; payment instructions may now be provided." },
          cancel: { from: ["requested", "awaiting_payment"], to: "cancelled", note: "Cancelled by Shop Staff." },
          processing: { from: ["paid"], to: "processing", note: "Payment verified; order processing started." },
          complete: { from: ["processing"], to: "completed", note: "Order delivery completed by Shop Staff." }
        };
        const transition = transitions[action];
        if (!transition) return interaction.editReply("Invalid order action.");
        if (!transition.from.includes(order.status)) {
          return interaction.editReply(`This action is not available while the order is **${order.status}**. Payment must be verified before processing.`);
        }

        const updated = await ShopOrder.findOneAndUpdate(
          { _id: order._id, guildId: interaction.guildId, status: { $in: transition.from } },
          { $set: { status: transition.to }, $push: { statusHistory: { status: transition.to, changedBy: interaction.user.id, note: transition.note, changedAt: new Date() } } },
          { new: true }
        );
        if (!updated) return interaction.editReply("Another staff member changed this order. Refresh and try again.");

        const channel = await interaction.guild.channels.fetch(updated.orderChannelId).catch(() => null);
        if (channel?.isTextBased()) {
          const labels = { awaiting_payment: "🟠 Awaiting Payment", processing: "🔵 Processing", completed: "🟢 Completed", cancelled: "🔴 Cancelled" };
          await channel.send({ content: `**Order status updated:** ${labels[updated.status] || updated.status}\nUpdated by: <@${interaction.user.id}>`, allowedMentions: { users: [interaction.user.id] } }).catch(console.error);
          const nextButtons = new ActionRowBuilder();
          if (updated.status === "paid") {
            nextButtons.addComponents(new ButtonBuilder().setCustomId(`shop_order:processing:${updated._id}`).setLabel("Start Processing").setStyle(ButtonStyle.Primary));
          } else if (updated.status === "processing") {
            nextButtons.addComponents(new ButtonBuilder().setCustomId(`shop_order:complete:${updated._id}`).setLabel("Mark Completed").setStyle(ButtonStyle.Success));
          } else if (updated.status === "requested") {
            nextButtons.addComponents(new ButtonBuilder().setCustomId(`shop_order:accept:${updated._id}`).setLabel("Accept / Request Payment").setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId(`shop_order:cancel:${updated._id}`).setLabel("Cancel").setStyle(ButtonStyle.Danger));
          }
          if (nextButtons.components.length) await channel.send({ content: "Staff actions:", components: [nextButtons] }).catch(console.error);
        }

        const customer = await interaction.client.users.fetch(updated.userId).catch(() => null);
        if (customer) await customer.send(`Update for **${updated.orderNumber}**: your order status is now **${updated.status}**.`).catch(() => null);
        return interaction.editReply(`✅ Order **${updated.orderNumber}** updated to **${updated.status}**.`);
      } catch (error) {
        console.error("Shop order staff action error:", error);
        return interaction.editReply("Could not update this order. Check permissions and MongoDB.").catch(() => null);
      }
    }

    // =====================================
    // 1. ACCEPT RULES BUTTON
    // =====================================

    if (
      interaction.isButton() &&
      interaction.customId === "accept_rules"
    ) {
      try {
        if (!interaction.guild) {
          return interaction.reply({
            content: "❌ Use this button inside the server.",
            flags: MessageFlags.Ephemeral
          });
        }

        await interaction.deferReply({
          flags: MessageFlags.Ephemeral
        });

        const guild = interaction.guild;
        const verifiedRoleId = process.env.VERIFIED_ROLE_ID;

        if (!verifiedRoleId) {
          return interaction.editReply(
            "❌ Verified role is not configured."
          );
        }

        const member = await guild.members.fetch(interaction.user.id);
        const verifiedRole = await guild.roles.fetch(verifiedRoleId);
        const botMember = await guild.members.fetchMe();

        if (!verifiedRole) {
          return interaction.editReply("❌ Verified role not found.");
        }

        if (
          !botMember.permissions.has(PermissionFlagsBits.ManageRoles) ||
          verifiedRole.managed ||
          verifiedRole.position >= botMember.roles.highest.position
        ) {
          return interaction.editReply(
            "❌ Check my Manage Roles permission and role hierarchy."
          );
        }

        if (member.roles.cache.has(verifiedRole.id)) {
          return interaction.editReply(
            "✅ You are already verified!"
          );
        }

        await member.roles.add(
          verifiedRole,
          "Accepted 8BittDRAGONS server rules"
        );

        try {
          await Member.findOneAndUpdate(
            {
              guildId: guild.id,
              userId: member.id
            },
            {
              $set: {
                username: interaction.user.username,
                isVerified: true,
                verifiedAt: new Date()
              },
              $setOnInsert: {
                guildId: guild.id,
                userId: member.id,
                accountCreatedAt: interaction.user.createdAt,
                joinedAt: member.joinedAt || new Date(),
                isMember: true,
                joinCount: 1
              }
            },
            {
              upsert: true,
              new: true,
              setDefaultsOnInsert: true
            }
          );
        } catch (dbError) {
          console.error("Verification MongoDB error:", dbError);
        }

        return interaction.editReply(
          "🎉 **Verification successful!** Welcome to 8BittDRAGONS!"
        );

      } catch (error) {
        console.error("Rules verification error:", error);

        if (interaction.deferred || interaction.replied) {
          return interaction.editReply(
            "❌ Verification failed. Contact a moderator."
          ).catch(console.error);
        }

        return interaction.reply({
          content: "❌ Verification failed. Contact a moderator.",
          flags: MessageFlags.Ephemeral
        }).catch(console.error);
      }
    }

    // =====================================
    // 2. TICKET CATEGORY DROPDOWN
    // =====================================

    if (
      interaction.isStringSelectMenu() &&
      interaction.customId === "ticket_category_select"
    ) {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      let createdChannel = null;

      try {
        const guild = interaction.guild;

        if (!guild) {
          return interaction.editReply(
            "❌ Tickets can only be created inside the server."
          );
        }

        const categoryKey = interaction.values[0];
        const category = TICKET_CATEGORIES[categoryKey];

        if (!category) {
          return interaction.editReply("❌ Invalid ticket category.");
        }

        const existingTicket = await Ticket.findOne({
          guildId: guild.id,
          userId: interaction.user.id,
          status: { $in: ["open", "claimed"] }
        });

        if (existingTicket) {
          const existingChannel = await guild.channels
            .fetch(existingTicket.channelId)
            .catch(() => null);

          if (existingChannel) {
            return interaction.editReply(
              `⚠️ You already have an open ticket: ${existingChannel}`
            );
          }

          existingTicket.status = "closed";
          existingTicket.closedAt = new Date();
          existingTicket.closedBy = client.user.id;
          await existingTicket.save();
        }

        const botMember = await guild.members.fetchMe();

        if (!botMember.permissions.has(
          PermissionFlagsBits.ManageChannels
        )) {
          return interaction.editReply(
            "❌ I need Manage Channels permission to create tickets."
          );
        }

        const staffRoleIds = getStaffRoleIds();

        if (staffRoleIds.length === 0) {
          return interaction.editReply(
            "❌ Configure TICKET_STAFF_ROLE_IDS in your .env first."
          );
        }

        const staffRoles = [];

        for (const roleId of staffRoleIds) {
          const role = await guild.roles.fetch(roleId).catch(() => null);

          if (role) staffRoles.push(role);
        }

        if (staffRoles.length === 0) {
          return interaction.editReply(
            "❌ None of the configured ticket staff roles were found."
          );
        }

        const ticketNumber = await getNextTicketNumber(guild.id);
        const ticketName = `ticket-${String(ticketNumber).padStart(4, "0")}`;

        const permissionOverwrites = [
          {
            id: guild.roles.everyone.id,
            deny: [PermissionFlagsBits.ViewChannel]
          },
          {
            id: interaction.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory,
              PermissionFlagsBits.AttachFiles,
              PermissionFlagsBits.EmbedLinks
            ]
          },
          {
            id: client.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory,
              PermissionFlagsBits.ManageChannels,
              PermissionFlagsBits.ManageMessages
            ]
          },
          ...staffRoles.map(role => ({
            id: role.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory,
              PermissionFlagsBits.ManageMessages
            ]
          }))
        ];

        createdChannel = await guild.channels.create({
          name: ticketName,
          type: ChannelType.GuildText,
          parent: interaction.channel?.parentId || undefined,
          topic: `Ticket #${ticketNumber} | ${category.label} | Created by ${interaction.user.tag}`,
          permissionOverwrites,
          reason: `Support ticket created by ${interaction.user.tag}`
        });

        try {
          await Ticket.create({
            guildId: guild.id,
            channelId: createdChannel.id,
            ticketNumber,
            userId: interaction.user.id,
            username: interaction.user.username,
            category: categoryKey,
            description: "Awaiting member's message.",
            status: "open"
          });
        } catch (dbError) {
          await createdChannel.delete(
            "Ticket database creation failed"
          ).catch(console.error);

          createdChannel = null;
          throw dbError;
        }

        const embed = new EmbedBuilder()
          .setColor("#18C48F")
          .setTitle(`${category.emoji} ${category.label}`)
          .setDescription(
            `Welcome ${interaction.user}!\n\n` +
            "Your private support ticket has been created.\n" +
            "Please describe your issue clearly and provide relevant screenshots or evidence."
          )
          .addFields(
            {
              name: "Ticket Number",
              value: `#${ticketNumber}`,
              inline: true
            },
            {
              name: "Created By",
              value: interaction.user.tag,
              inline: true
            },
            {
              name: "Status",
              value: "🟢 Open",
              inline: true
            }
          )
          .setFooter({
            text: "8BittDRAGONS Support Team"
          })
          .setTimestamp();

        await createdChannel.send({
          content:
            `${interaction.user} ` +
            staffRoles.map(role => `<@&${role.id}>`).join(" "),
          embeds: [embed],
          components: [getTicketButtons()],
          allowedMentions: {
            users: [interaction.user.id],
            roles: staffRoles.map(role => role.id)
          }
        });

        return interaction.editReply(
          `✅ Your ticket has been created: ${createdChannel}`
        );

      } catch (error) {
        console.error("Ticket creation error:", error);

        if (createdChannel) {
          await createdChannel.delete(
            "Ticket creation did not complete"
          ).catch(console.error);
        }

        return interaction.editReply(
          "❌ Could not create your ticket. Check bot permissions, staff role IDs and MongoDB."
        );
      }
    }

    // =====================================
    // 3. CLAIM AND CLOSE TICKET BUTTONS
    // =====================================

    if (
      interaction.isButton() &&
      ["ticket_claim", "ticket_close"].includes(interaction.customId)
    ) {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      try {
        const guild = interaction.guild;

        if (!guild) {
          return interaction.editReply(
            "❌ This action can only be used inside the server."
          );
        }

        const ticket = await Ticket.findOne({
          guildId: guild.id,
          channelId: interaction.channelId
        });

        if (!ticket) {
          return interaction.editReply(
            "❌ This channel is not a registered ticket."
          );
        }

        const member = await guild.members.fetch(interaction.user.id);

        if (!isTicketStaff(member)) {
          return interaction.editReply(
            "❌ Only authorized staff members can manage tickets."
          );
        }

        if (interaction.customId === "ticket_claim") {
          if (ticket.status === "closed") {
            return interaction.editReply(
              "❌ This ticket is already closed."
            );
          }

          if (ticket.claimedBy) {
            return interaction.editReply(
              `⚠️ This ticket has already been claimed by <@${ticket.claimedBy}>.`
            );
          }

          ticket.status = "claimed";
          ticket.claimedBy = interaction.user.id;
          await ticket.save();

          await interaction.channel.send({
            content: `🙋 This ticket has been claimed by ${interaction.user}.`,
            allowedMentions: { users: [interaction.user.id] }
          });

          await sendTicketLog(
            guild,
            new EmbedBuilder()
              .setColor("#3498DB")
              .setTitle("🙋 Ticket Claimed")
              .addFields(
                {
                  name: "Ticket",
                  value: `#${ticket.ticketNumber}`,
                  inline: true
                },
                {
                  name: "Claimed By",
                  value: `${interaction.user.tag} (${interaction.user.id})`,
                  inline: true
                },
                {
                  name: "Channel",
                  value: `${interaction.channel}`,
                  inline: true
                }
              )
              .setTimestamp()
          );

          return interaction.editReply(
            "✅ You have successfully claimed this ticket."
          );
        }

        if (ticket.status === "closed") {
          return interaction.editReply(
            "⚠️ This ticket is already closed."
          );
        }

        const transcriptHtml = await generateTranscript(interaction.channel);

        const transcriptFile = new AttachmentBuilder(
          Buffer.from(transcriptHtml, "utf8"),
          {
            name: `ticket-${ticket.ticketNumber}-transcript.html`
          }
        );

        const logChannelId = process.env.LOG_CHANNEL_ID;

        const logChannel = logChannelId
          ? await guild.channels.fetch(logChannelId).catch(() => null)
          : null;

        if (
          !logChannel ||
          !logChannel.isTextBased() ||
          typeof logChannel.send !== "function"
        ) {
          throw new Error("LOG_CHANNEL_ID is missing or unavailable.");
        }

        await logChannel.send({
          content:
            `📄 **Ticket Transcript | #${ticket.ticketNumber}**\n` +
            `**Channel:** #${interaction.channel.name}\n` +
            `**Created by:** <@${ticket.userId}>\n` +
            `**Closed by:** <@${interaction.user.id}>`,
          files: [transcriptFile],
          allowedMentions: {
            users: [ticket.userId, interaction.user.id]
          }
        });

        ticket.status = "closed";
        ticket.closedBy = interaction.user.id;
        ticket.closedAt = new Date();
        await ticket.save();

        await interaction.channel.permissionOverwrites.edit(
          ticket.userId,
          {
            ViewChannel: false,
            SendMessages: false
          }
        );

        await interaction.channel.setName(
          `closed-${interaction.channel.name}`.slice(0, 100)
        );

        const disabledRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("ticket_claim")
            .setLabel("Claim Ticket")
            .setEmoji("🙋")
            .setStyle(ButtonStyle.Primary)
            .setDisabled(true),

          new ButtonBuilder()
            .setCustomId("ticket_close")
            .setLabel("Closed")
            .setEmoji("🔒")
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(true)
        );

        await interaction.message.edit({
          components: [disabledRow]
        });

        await interaction.channel.send({
          embeds: [
            new EmbedBuilder()
              .setColor("#E74C3C")
              .setTitle("🔒 Ticket Closed")
              .setDescription(
                `Closed by ${interaction.user}.\n\n` +
                "📄 Transcript has been saved in #server-logs."
              )
              .setTimestamp()
          ],
          allowedMentions: { users: [interaction.user.id] }
        });

        await sendTicketLog(
          guild,
          new EmbedBuilder()
            .setColor("#E74C3C")
            .setTitle("🔒 Ticket Closed")
            .addFields(
              {
                name: "Ticket",
                value: `#${ticket.ticketNumber}`,
                inline: true
              },
              {
                name: "Created By",
                value: `<@${ticket.userId}>`,
                inline: true
              },
              {
                name: "Closed By",
                value: `${interaction.user.tag} (${interaction.user.id})`,
                inline: true
              },
              {
                name: "Channel",
                value: `#${interaction.channel.name}`,
                inline: true
              }
            )
            .setTimestamp()
        );

        return interaction.editReply(
          "✅ Ticket closed successfully. Transcript uploaded to server logs."
        );

      } catch (error) {
        console.error("Ticket button error:", error);

        return interaction.editReply(
          "❌ Could not complete this ticket action. Check bot permissions."
        ).catch(console.error);
      }
    }

    // =====================================
    // 4. SELF-SERVICE ROLE BUTTONS
    // =====================================

    if (
      interaction.isButton() &&
      ["selfrole_gamer", "selfrole_valorant"].includes(interaction.customId)
    ) {
      try {
        if (!interaction.guild) {
          return interaction.reply({
            content: "❌ Use this button inside the server.",
            flags: MessageFlags.Ephemeral
          });
        }

        await interaction.deferReply({
          flags: MessageFlags.Ephemeral
        });

        const roleConfig = {
          selfrole_gamer: {
            id: process.env.GAMER_ROLE_ID,
            name: "🎮 Gamer"
          },
          selfrole_valorant: {
            id: process.env.VALORANT_PRO_ROLE_ID,
            name: "🎯 Valorant Pro"
          }
        };

        const config = roleConfig[interaction.customId];

        if (!config.id) {
          return interaction.editReply(
            "❌ This role is not configured in the bot."
          );
        }

        const guild = interaction.guild;
        const member = await guild.members.fetch(interaction.user.id);
        const role = await guild.roles.fetch(config.id);
        const botMember = await guild.members.fetchMe();

        if (!role) {
          return interaction.editReply("❌ Role not found.");
        }

        if (
          !botMember.permissions.has(PermissionFlagsBits.ManageRoles) ||
          role.managed ||
          role.position >= botMember.roles.highest.position
        ) {
          return interaction.editReply(
            "❌ The bot needs Manage Roles permission and must be above this role."
          );
        }

        if (member.roles.cache.has(role.id)) {
          await member.roles.remove(role);

          return interaction.editReply(
            `✅ Removed ${config.name} from your profile.`
          );
        }

        await member.roles.add(role);

        return interaction.editReply(
          `🎉 Successfully added ${config.name} to your profile!`
        );

      } catch (error) {
        console.error("Self-service role error:", error);

        if (interaction.deferred || interaction.replied) {
          return interaction.editReply(
            "❌ Could not update your role. Please contact staff."
          ).catch(console.error);
        }
      }
    }

    // =====================================
    // 5. SUGGESTION STAFF REVIEW BUTTONS
    // =====================================

    if (
      interaction.isButton() &&
      (
        interaction.customId.startsWith("suggest_approve:") ||
        interaction.customId.startsWith("suggest_reject:")
      )
    ) {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      try {
        if (!interaction.guild) {
          return interaction.editReply(
            "❌ This action can only be used inside the server."
          );
        }

        const member = await interaction.guild.members.fetch(
          interaction.user.id
        );

        if (!isTicketStaff(member)) {
          return interaction.editReply(
            "❌ Only authorized staff can review suggestions."
          );
        }

        const [action, suggestionId] = interaction.customId.split(":");

        const newStatus =
          action === "suggest_approve" ? "approved" : "rejected";

        const suggestion = await Suggestion.findOneAndUpdate(
          {
            _id: suggestionId,
            guildId: interaction.guildId,
            channelId: interaction.channelId,
            messageId: interaction.message.id,
            status: "pending"
          },
          {
            $set: {
              status: newStatus,
              reviewedBy: interaction.user.id,
              reviewedAt: new Date()
            }
          },
          { new: true }
        );

        if (!suggestion) {
          return interaction.editReply(
            "⚠️ This suggestion was already reviewed or could not be found."
          );
        }

        const originalEmbed = interaction.message.embeds[0];

        if (!originalEmbed) {
          throw new Error("Suggestion embed not found.");
        }

        const updatedEmbed = EmbedBuilder.from(originalEmbed)
          .setColor(newStatus === "approved" ? "#18C48F" : "#E74C3C")
          .addFields({
            name: "Staff Decision",
            value:
              `${newStatus === "approved" ? "✅ Approved" : "❌ Rejected"} ` +
              `by ${interaction.user}`,
            inline: false
          });

        const disabledRows = interaction.message.components.map(row =>
          new ActionRowBuilder().addComponents(
            row.components.map(component =>
              ButtonBuilder.from(component).setDisabled(true)
            )
          )
        );

        await interaction.message.edit({
          embeds: [updatedEmbed],
          components: disabledRows
        });

        await sendTicketLog(
          interaction.guild,
          new EmbedBuilder()
            .setColor(newStatus === "approved" ? "#18C48F" : "#E74C3C")
            .setTitle(
              newStatus === "approved"
                ? "✅ Suggestion Approved"
                : "❌ Suggestion Rejected"
            )
            .addFields(
              {
                name: "Suggestion ID",
                value: String(suggestion._id),
                inline: true
              },
              {
                name: "Reviewed By",
                value: interaction.user.tag,
                inline: true
              },
              {
                name: "Channel",
                value: `${interaction.channel}`,
                inline: true
              }
            )
            .setTimestamp()
        );

        return interaction.editReply(
          `✅ Suggestion ${newStatus} successfully.`
        );

      } catch (error) {
        console.error("Suggestion staff review error:", error);

        return interaction.editReply(
          "❌ Could not review this suggestion. Please try again."
        ).catch(console.error);
      }
    }

    // =====================================
    // 6. SUGGESTION VOTING BUTTONS
    // =====================================

    if (
      interaction.isButton() &&
      (
        interaction.customId.startsWith("suggest_upvote:") ||
        interaction.customId.startsWith("suggest_downvote:")
      )
    ) {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral
      });

      try {
        const [action, suggestionId] = interaction.customId.split(":");

        const suggestion = await Suggestion.findOne({
          _id: suggestionId,
          guildId: interaction.guildId,
          channelId: interaction.channelId,
          messageId: interaction.message.id
        });

        if (!suggestion) {
          return interaction.editReply("❌ Suggestion not found.");
        }

        if (suggestion.status !== "pending") {
          return interaction.editReply(
            "⚠️ Voting is closed for this suggestion."
          );
        }

        const userId = interaction.user.id;
        const upvotes = suggestion.upvotes || [];
        const downvotes = suggestion.downvotes || [];

        if (action === "suggest_upvote") {
          const alreadyVoted = upvotes.includes(userId);

          suggestion.upvotes = upvotes.filter(id => id !== userId);
          suggestion.downvotes = downvotes.filter(id => id !== userId);

          if (!alreadyVoted) {
            suggestion.upvotes.push(userId);
          }
        } else {
          const alreadyVoted = downvotes.includes(userId);

          suggestion.downvotes = downvotes.filter(id => id !== userId);
          suggestion.upvotes = upvotes.filter(id => id !== userId);

          if (!alreadyVoted) {
            suggestion.downvotes.push(userId);
          }
        }

        await suggestion.save();

        const originalEmbed = interaction.message.embeds[0];

        if (!originalEmbed) {
          throw new Error("Suggestion embed not found.");
        }

        const updatedEmbed = EmbedBuilder.from(originalEmbed);

        const voteFieldIndex = updatedEmbed.data.fields?.findIndex(
          field => field.name === "🗳️ Votes"
        );

        if (voteFieldIndex !== undefined && voteFieldIndex >= 0) {
          updatedEmbed.spliceFields(voteFieldIndex, 1, {
            name: "🗳️ Votes",
            value:
              `👍 ${suggestion.upvotes.length} Upvotes | ` +
              `👎 ${suggestion.downvotes.length} Downvotes`
          });
        }

        await interaction.message.edit({
          embeds: [updatedEmbed]
        });

        return interaction.editReply(
          "✅ Your vote has been updated successfully!"
        );

      } catch (error) {
        console.error("Suggestion voting error:", error);

        return interaction.editReply(
          "❌ Could not update your vote. Please try again."
        ).catch(console.error);
      }
    }

    // =====================================
    // 7. REPORT STAFF MANAGEMENT BUTTONS
    // IMPORTANT: THIS MUST BE BEFORE THE
    // SLASH COMMAND GUARD BELOW.
    // =====================================

    if (
      interaction.isButton() &&
      (
        interaction.customId.startsWith("report_claim:") ||
        interaction.customId.startsWith("report_resolve:") ||
        interaction.customId.startsWith("report_reject:")
      )
    ) {
      // Acknowledge immediately to prevent Discord's timeout.
      try {
        await interaction.deferReply({
          flags: MessageFlags.Ephemeral
        });
      } catch (ackError) {
        console.error("Report interaction acknowledgement error:", ackError);
        return;
      }

      try {
        const guild = interaction.guild;

        if (!guild) {
          return interaction.editReply(
            "❌ This action can only be used inside the server."
          );
        }

        const staffMember = await guild.members.fetch(
          interaction.user.id
        );

        if (!isTicketStaff(staffMember)) {
          return interaction.editReply(
            "❌ Only authorized staff members can manage reports."
          );
        }

        const [action, reportId] = interaction.customId.split(":");

        if (!["report_claim", "report_resolve", "report_reject"].includes(action)) {
          return interaction.editReply("❌ Invalid report action.");
        }

        const report = await Report.findOne({
          _id: reportId,
          guildId: guild.id,
          reportChannelId: interaction.channelId,
          reportMessageId: interaction.message.id
        });

        if (!report) {
          return interaction.editReply("❌ Report not found.");
        }

        if (["resolved", "rejected"].includes(report.status)) {
          return interaction.editReply(
            "⚠️ This report has already been closed."
          );
        }

        let newStatus;
        let actionTitle;
        let actionColor;

        if (action === "report_claim") {
          newStatus = "claimed";
          actionTitle = "🙋 Report Claimed";
          actionColor = "#3498DB";
        } else if (action === "report_resolve") {
          newStatus = "resolved";
          actionTitle = "✅ Report Resolved";
          actionColor = "#18C48F";
        } else {
          newStatus = "rejected";
          actionTitle = "❌ Report Rejected";
          actionColor = "#E74C3C";
        }

        const allowedPreviousStatuses =
          action === "report_claim"
            ? ["pending"]
            : ["pending", "claimed"];

        const updateFields = {
          status: newStatus,
          updatedAt: new Date()
        };

        if (action === "report_claim") {
          updateFields.claimedBy = interaction.user.id;
        } else {
          updateFields.resolvedBy = interaction.user.id;
        }

        // Atomic update prevents two staff members from
        // processing the same report at the same time.
        const updatedReport = await Report.findOneAndUpdate(
          {
            _id: reportId,
            guildId: guild.id,
            reportChannelId: interaction.channelId,
            reportMessageId: interaction.message.id,
            status: { $in: allowedPreviousStatuses }
          },
          {
            $set: updateFields
          },
          { new: true }
        );

        if (!updatedReport) {
          return interaction.editReply(
            "⚠️ Another staff member has already updated this report. Please try again."
          );
        }

        const statusLabels = {
          pending: "🟡 Pending",
          claimed: `🔵 Claimed by <@${updatedReport.claimedBy}>`,
          resolved: "✅ Resolved",
          rejected: "❌ Rejected"
        };

        const originalEmbed = interaction.message.embeds[0];

        if (!originalEmbed) {
          throw new Error("Original report embed not found.");
        }

        const updatedEmbed = EmbedBuilder.from(originalEmbed);

        const fields = updatedEmbed.data.fields || [];

        const statusIndex = fields.findIndex(
          field => field.name === "📌 Status"
        );

        if (statusIndex !== -1) {
          fields[statusIndex] = {
            ...fields[statusIndex],
            value: statusLabels[newStatus]
          };
        } else {
          fields.push({
            name: "📌 Status",
            value: statusLabels[newStatus],
            inline: true
          });
        }

        const staffActionIndex = fields.findIndex(
          field => field.name === "👮 Staff Action"
        );

        const staffActionField = {
          name: "👮 Staff Action",
          value:
            `${actionTitle}\n` +
            `**Staff:** ${interaction.user.tag}\n` +
            `**Status:** ${statusLabels[newStatus]}`,
          inline: false
        };

        if (staffActionIndex >= 0) {
          fields[staffActionIndex] = staffActionField;
        } else {
          fields.push(staffActionField);
        }

        updatedEmbed
          .setFields(fields)
          .setColor(actionColor);

        const isClosed = ["resolved", "rejected"].includes(newStatus);

        const buttons = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`report_claim:${reportId}`)
            .setLabel("Claim")
            .setEmoji("🙋")
            .setStyle(ButtonStyle.Primary)
            .setDisabled(true),

          new ButtonBuilder()
            .setCustomId(`report_resolve:${reportId}`)
            .setLabel("Resolve")
            .setEmoji("✅")
            .setStyle(ButtonStyle.Success)
            .setDisabled(isClosed),

          new ButtonBuilder()
            .setCustomId(`report_reject:${reportId}`)
            .setLabel("Reject")
            .setEmoji("❌")
            .setStyle(ButtonStyle.Danger)
            .setDisabled(isClosed)
        );

        // Update the Discord report message.
        await interaction.message.edit({
          embeds: [updatedEmbed],
          components: [buttons]
        });

        await sendTicketLog(
          guild,
          new EmbedBuilder()
            .setColor(actionColor)
            .setTitle(actionTitle)
            .addFields(
              {
                name: "Report ID",
                value: String(updatedReport._id),
                inline: true
              },
              {
                name: "Reported Member",
                value: `<@${updatedReport.reportedUserId}>`,
                inline: true
              },
              {
                name: "Staff Member",
                value: `${interaction.user.tag} (${interaction.user.id})`,
                inline: false
              },
              {
                name: "New Status",
                value: statusLabels[newStatus],
                inline: true
              }
            )
            .setTimestamp()
        );

        return interaction.editReply(
          `✅ Report successfully updated to **${newStatus}**.`
        );

      } catch (error) {
        console.error("Report management error:", error);

        return interaction.editReply(
          "❌ Could not update this report. Please check the bot permissions and MongoDB."
        ).catch(console.error);
      }
    }

    // =====================================
    // 8. SLASH COMMANDS
    // ALL BUTTON AND SELECT HANDLERS MUST
    // BE ABOVE THIS GUARD.
    // =====================================

    if (!interaction.isChatInputCommand()) return;

    const command = client.commands.get(
      interaction.commandName
    );

    if (!command) {
      return interaction.reply({
        content: "❌ Command not found.",
        flags: MessageFlags.Ephemeral
      }).catch(console.error);
    }

    try {
      await command.execute(interaction);

    } catch (error) {
      console.error(
        `Command error (${interaction.commandName}):`,
        error
      );

      const reply = {
        content: "❌ Something went wrong while executing this command.",
        flags: MessageFlags.Ephemeral
      };

      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(reply).catch(console.error);
      } else {
        await interaction.reply(reply).catch(console.error);
      }
    }
  });
};
