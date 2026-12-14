const { SlashCommandBuilder, PermissionFlagsBits } = require("discord.js");
const ShopProduct = require("../models/ShopProduct");

function isShopAdmin(member) {
  const ids = [process.env.ADMIN_ROLE_ID, process.env.SHOP_STAFF_ROLE_ID].filter(Boolean);
  return member && (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.roles.cache.some(role => ids.includes(role.id))
  );
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("shop-add")
    .setDescription("Add a Valorant product to the 8BittDRAGONS shop")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName("type").setDescription("Product type").setRequired(true)
      .addChoices(
        { name: "Valorant VP top-up", value: "vp_topup" },
        { name: "Official gift card", value: "gift_card" }
      ))
    .addStringOption(o => o.setName("name").setDescription("Product/package name").setRequired(true).setMaxLength(100))
    .addNumberOption(o => o.setName("price").setDescription("Price in INR").setRequired(true).setMinValue(1))
    .addStringOption(o => o.setName("region").setDescription("Supported region (e.g. India)").setRequired(true).setMaxLength(50))
    .addStringOption(o => o.setName("description").setDescription("Short product details").setRequired(false).setMaxLength(1000)),
  async execute(interaction) {
    if (!isShopAdmin(interaction.member)) {
      return interaction.reply({ content: "You are not allowed to manage shop products.", ephemeral: true });
    }
    const product = await ShopProduct.create({
      type: interaction.options.getString("type"),
      name: interaction.options.getString("name"),
      price: interaction.options.getNumber("price"),
      region: interaction.options.getString("region"),
      description: interaction.options.getString("description") || "",
      createdBy: interaction.user.id
    });
    return interaction.reply({
      content: `✅ Added **${product.name}** — ₹${product.price.toFixed(2)} (${product.type === "vp_topup" ? "VP top-up" : "Gift card"}). Use /shop-setup to publish it.`,
      ephemeral: true
    });
  }
};
