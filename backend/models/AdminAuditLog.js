const mongoose = require('mongoose');

const adminAuditLogSchema = new mongoose.Schema({
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null, index: true },
    event: { type: String, required: true, trim: true, maxlength: 100, index: true },
    targetType: { type: String, default: '', trim: true, maxlength: 80 },
    targetId: { type: String, default: '', trim: true, maxlength: 120 },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    success: { type: Boolean, default: true },
    ipAddress: { type: String, default: '', maxlength: 64 },
}, { timestamps: true });

adminAuditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AdminAuditLog', adminAuditLogSchema);
