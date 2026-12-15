const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
    phoneNumber: { type: String, required: true },
    amount: { type: Number, required: true, min: 1 },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null, index: true },
    status: {
        type: String,
        enum: ['initiating', 'pending', 'completed', 'failed'],
        default: 'initiating',
        index: true,
    },
    merchantRequestId: { type: String, default: null },
    checkoutRequestId: { type: String, unique: true, sparse: true },
    mpesaReceiptNumber: { type: String, default: null },
    resultCode: { type: String, default: null },
    resultDescription: { type: String, default: null },
}, { timestamps: true });

module.exports = mongoose.model('Payment', paymentSchema);
