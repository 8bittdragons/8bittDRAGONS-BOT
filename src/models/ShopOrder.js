const mongoose = require("mongoose");

const ShopOrderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true, index: true },
  guildId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  username: String,
  productId: { type: mongoose.Schema.Types.ObjectId, ref: "ShopProduct", required: true },
  productName: String,
  productType: { type: String, enum: ["vp_topup", "gift_card"], required: true },
  amount: { type: Number, required: true, min: 1 },
  region: String,
  customerDetails: {
    riotId: { type: String, default: "" },
    riotTagline: { type: String, default: "" },
    giftCardRegion: { type: String, default: "" },
    deliveryEmail: { type: String, default: "" }
  },
  status: {
    type: String,
    enum: ["requested", "awaiting_payment", "paid", "processing", "completed", "cancelled", "refunded"],
    default: "requested",
    index: true
  },
  statusHistory: [{
    status: { type: String, required: true },
    changedBy: { type: String, default: "system" },
    note: { type: String, default: "" },
    changedAt: { type: Date, default: Date.now }
  }],
  orderChannelId: String,
  paymentProvider: { type: String, default: "not_configured" },
  paymentReference: String,
  paymentVerifiedAt: Date,
  deliveryDetails: { type: String, default: "" },
  staffNote: { type: String, default: "" }
}, { timestamps: true });

module.exports = mongoose.models.ShopOrder ||
  mongoose.model("ShopOrder", ShopOrderSchema);
