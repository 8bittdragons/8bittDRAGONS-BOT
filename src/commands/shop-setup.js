const {
  SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle
} = require("discord.js");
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
    .setName("shop-setup")
    .setDescription("Publish active Valorant products in a shop channel")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o => o.setName("channel").setDescription("Valorant Store or Top-ups channel").setRequired(true)),
  async execute(interaction) {
    if (!isShopAdmin(interaction.member)) {
      return interaction.reply({ content: "You are not allowed to publish shop products.", ephemeral: true });
    }
    const channel = interaction.options.getChannel("channel");
    if (!channel || !channel.isTextBased() || !channel.guild) {
      return interaction.reply({ content: "Choose a text channel in this server.", ephemeral: true });
    }
    await interaction.deferReply({ ephemeral: true });
    const products = await ShopProduct.find({ active: true }).sort({ type: 1, price: 1 }).limit(50);
    if (!products.length) {
      return interaction.editReply("No active products yet. Add products first with /shop-add.");
    }
    let sent = 0;
    for (const p of products) {
      const kind = p.type === "vp_topup" ? "VALORANT POINTS TOP-UP" : "OFFICIAL VALORANT GIFT CARD";
      const embed = new EmbedBuilder()
        .setColor(0xE94B4B)
        .setTitle(`🎯 ${p.name}`)
        .setDescription(p.description || "Contact Shop Staff for availability and delivery details.")
        .addFields(
          { name: "Product", value: kind, inline: true },
          { name: "Price", value: `₹${p.price.toFixed(2)}`, inline: true },
          { name: "Region", value: p.region, inline: true },
          { name: "Fulfilment", value: p.type === "vp_topup" ? "Riot ID + tagline required after order" : "Region and delivery email required after order" }
        )
        .setFooter({ text: "8BittDRAGONS Shop • Orders are confirmed by Shop Staff" });
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`shop_buy:${p._id}`).setLabel("Buy Now").setEmoji("🛒").setStyle(ButtonStyle.Success)
      );
      await channel.send({ embeds: [embed], components: [row] });
      sent++;
    }
    return interaction.editReply(`✅ Published ${sent} Valorant product(s) in ${channel}.`);
  }
};
