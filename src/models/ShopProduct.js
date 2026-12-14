const mongoose = require("mongoose");

const ShopProductSchema = new mongoose.Schema({
  game: { type: String, default: "valorant", index: true },
  type: { type: String, enum: ["vp_topup", "gift_card"], required: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, default: "", maxlength: 1000 },
  price: { type: Number, required: true, min: 1 },
  region: { type: String, default: "India" },
  active: { type: Boolean, default: true },
  createdBy: String
}, { timestamps: true });

module.exports = mongoose.models.ShopProduct ||
  mongoose.model("ShopProduct", ShopProductSchema);
