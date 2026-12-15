const mongoose = require('mongoose');

const inventoryMovementSchema = new mongoose.Schema({
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    variantId: { type: mongoose.Schema.Types.ObjectId, default: null },
    variantName: { type: String, trim: true, maxlength: 120, default: '' },
    sku: { type: String, trim: true, uppercase: true, maxlength: 80, default: '' },
    type: {
        type: String,
        enum: ['initial', 'transfer', 'restock', 'reduction', 'adjustment', 'reservation', 'release'],
        required: true,
        index: true,
    },
    quantityChange: { type: Number, required: true },
    stockBefore: { type: Number, required: true, min: 0 },
    stockAfter: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
}, { timestamps: true });

inventoryMovementSchema.index({ product: 1, createdAt: -1 });

module.exports = mongoose.model('InventoryMovement', inventoryMovementSchema);
