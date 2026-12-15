const mongoose = require('mongoose');

const moderationHistorySchema = new mongoose.Schema({
  action: {
    type: String,
    enum: ['submitted', 'approved', 'rejected', 'deleted', 'reported', 'updated'],
    required: true,
  },
  performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  note: { type: String, trim: true, maxlength: 500, default: '' },
  at: { type: Date, default: Date.now },
}, { _id: false });

const reportSchema = new mongoose.Schema({
  reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
  reason: { type: String, trim: true, maxlength: 500, default: '' },
  at: { type: Date, default: Date.now },
}, { _id: false });

const productReviewSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  title: { type: String, trim: true, maxlength: 120, default: '' },
  content: { type: String, trim: true, maxlength: 3000, required: true },
  verifiedPurchase: { type: Boolean, default: false, index: true },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
    index: true,
  },
  reports: { type: [reportSchema], default: [] },
  moderationHistory: { type: [moderationHistorySchema], default: [] },
}, { timestamps: true });

productReviewSchema.index(
  { product: 1, customer: 1 },
  { unique: true, name: 'one_review_per_customer_product' },
);

module.exports = mongoose.model('ProductReview', productReviewSchema);
