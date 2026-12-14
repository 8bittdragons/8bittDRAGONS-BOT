const { SlashCommandBuilder, PermissionFlagsBits } = require("discord.js");
const ShopOrder = require("../models/ShopOrder");

function isShopStaff(member) {
  if (!member) return false;
  const ids = [process.env.ADMIN_ROLE_ID, process.env.SHOP_STAFF_ROLE_ID].filter(Boolean);
  return member.id === member.guild.ownerId ||
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.roles.cache.some(role => ids.includes(role.id));
}

const TRANSITIONS = {
  awaiting_payment: { from: ["requested"], note: "Staff accepted order." },
  processing: { from: ["paid"], note: "Payment verified; processing started." },
  completed: { from: ["processing"], note: "Delivery completed." },
  cancelled: { from: ["requested", "awaiting_payment"], note: "Order cancelled by staff." },
  refunded: { from: ["paid", "processing", "completed"], note: "Refund confirmed by staff." }
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName("shop-order-status")
    .setDescription("Update a Valorant shop order status")
    .addStringOption(o => o.setName("order").setDescription("Order number").setRequired(true))
    .addStringOption(o => o.setName("status").setDescription("New status").setRequired(true)
      .addChoices(
        { name: "Awaiting payment", value: "awaiting_payment" },
        { name: "Paid (webhook only)", value: "paid" },
        { name: "Processing", value: "processing" },
        { name: "Completed", value: "completed" },
        { name: "Cancelled", value: "cancelled" },
        { name: "Refunded", value: "refunded" }
      )),
  async execute(interaction) {
    if (!isShopStaff(interaction.member)) {
      return interaction.reply({ content: "Shop Staff or Admin only.", ephemeral: true });
    }
    const orderNumber = interaction.options.getString("order").trim().toUpperCase();
    const status = interaction.options.getString("status");
    if (status === "paid") {
      return interaction.reply({ content: "Payment cannot be marked paid manually. A verified Razorpay webhook is required; payment integration is not configured yet.", ephemeral: true });
    }
    const transition = TRANSITIONS[status];
    if (!transition) return interaction.reply({ content: "Invalid order status.", ephemeral: true });

    const order = await ShopOrder.findOne({ orderNumber, guildId: interaction.guildId });
    if (!order) return interaction.reply({ content: "Order not found.", ephemeral: true });
    if (!transition.from.includes(order.status)) {
      return interaction.reply({ content: `Cannot change **${order.status}** to **${status}**. Check the order workflow.`, ephemeral: true });
    }

    const updated = await ShopOrder.findOneAndUpdate(
      { _id: order._id, guildId: interaction.guildId, status: { $in: transition.from } },
      { $set: { status }, $push: { statusHistory: { status, changedBy: interaction.user.id, note: transition.note, changedAt: new Date() } } },
      { new: true }
    );
    if (!updated) return interaction.reply({ content: "Another staff member changed this order. Please check its current status.", ephemeral: true });

    const channel = updated.orderChannelId ? await interaction.guild.channels.fetch(updated.orderChannelId).catch(() => null) : null;
    if (channel?.isTextBased()) {
      await channel.send(`📌 **Order status:** ${status.replaceAll("_", " ")} (updated by ${interaction.user})`).catch(console.error);
    }
    const customer = await interaction.client.users.fetch(updated.userId).catch(() => null);
    if (customer) await customer.send(`Update for **${updated.orderNumber}**: your order status is now **${status.replaceAll("_", " ")}**.`).catch(() => null);
    return interaction.reply({ content: `✅ Order **${updated.orderNumber}** updated to **${status}**.`, ephemeral: true });
  }
};
