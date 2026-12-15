const mongoose = require("mongoose");

const commissionLedgerSchema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
  buyer: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true, index: true },
  seller: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true, index: true },
  idempotencyKey: { type: String, required: true, unique: true, maxlength: 160 },
  commissionBasis: { type: String, enum: ["sale", "sale_excluding_discount"], default: "sale_excluding_discount" },
  grossAmountMinor: { type: Number, required: true, min: 0 },
  commissionRateBasisPoints: { type: Number, required: true, min: 0, max: 10000 },
  commissionAmountMinor: { type: Number, required: true, min: 0 },
  sellerNetAmountMinor: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["posted", "refunded", "cancelled"], default: "posted", index: true },
  recordedAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

commissionLedgerSchema.index({ seller: 1, recordedAt: -1 });

module.exports = mongoose.model("CommissionLedger", commissionLedgerSchema);
