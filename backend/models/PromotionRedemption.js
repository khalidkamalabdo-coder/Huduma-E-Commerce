const mongoose = require('mongoose');

const promotionRedemptionSchema = new mongoose.Schema({
    promotion: { type: mongoose.Schema.Types.ObjectId, ref: 'Promotion', required: true, index: true },
    code: { type: String, required: true, uppercase: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    checkoutRequestId: { type: String, required: true, maxlength: 100 },
    orders: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true }],
    subtotalAmount: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, required: true, min: 0 },
}, { timestamps: true });

promotionRedemptionSchema.index(
    { buyer: 1, checkoutRequestId: 1 },
    { unique: true, partialFilterExpression: { checkoutRequestId: { $type: 'string' } } }
);
promotionRedemptionSchema.index({ promotion: 1, buyer: 1, createdAt: -1 });

module.exports = mongoose.model('PromotionRedemption', promotionRedemptionSchema);
