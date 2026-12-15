const mongoose = require('mongoose');

const shippingMethodSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 80, unique: true },
    description: { type: String, trim: true, maxlength: 300, default: '' },
    fee: { type: Number, required: true, min: 0, max: 1_000_000 },
    minDeliveryDays: { type: Number, required: true, min: 0, max: 90 },
    maxDeliveryDays: { type: Number, required: true, min: 0, max: 90 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
}, { timestamps: true });

module.exports = mongoose.model('ShippingMethod', shippingMethodSchema);
