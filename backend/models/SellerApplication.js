const mongoose = require("mongoose");

const sellerApplicationSchema = new mongoose.Schema({
  applicant: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true, unique: true, index: true },
  sellerType: { type: String, enum: ["business", "trade_partner"], required: true },
  status: {
    type: String,
    enum: ["draft", "pending", "under_review", "approved", "rejected", "suspended"],
    default: "draft",
    index: true,
  },
  businessName: { type: String, trim: true, maxlength: 160, default: "" },
  businessEmail: { type: String, trim: true, lowercase: true, maxlength: 160, default: "" },
  businessPhone: { type: String, trim: true, maxlength: 40, default: "" },
  businessType: { type: String, trim: true, maxlength: 120, default: "" },
  registrationNumber: { type: String, trim: true, maxlength: 120, default: "" },
  taxNumber: { type: String, trim: true, maxlength: 120, default: "" },
  location: { type: String, trim: true, maxlength: 200, default: "" },
  representativeName: { type: String, trim: true, maxlength: 120, default: "" },
  representativePhone: { type: String, trim: true, maxlength: 40, default: "" },
  experience: { type: String, trim: true, maxlength: 1000, default: "" },
  categories: [{ type: String, trim: true, maxlength: 80 }],
  documents: [{
    name: { type: String, trim: true, maxlength: 160, required: true },
    url: { type: String, trim: true, maxlength: 2048, required: true },
  }],
  reviewNote: { type: String, trim: true, maxlength: 2000, default: "" },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", default: null },
  reviewedAt: { type: Date, default: null },
  submittedAt: { type: Date, default: null },
}, { timestamps: true });

sellerApplicationSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("SellerApplication", sellerApplicationSchema);
