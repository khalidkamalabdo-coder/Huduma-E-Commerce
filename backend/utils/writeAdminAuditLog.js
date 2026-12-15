const AdminAuditLog = require('../models/AdminAuditLog');

async function writeAdminAuditLog(req, event, details = {}, target = {}, success = true, options = {}) {
    try {
        const auditLog = new AdminAuditLog({
            actor: req.user?._id || null,
            event,
            details,
            targetType: target.type || '',
            targetId: target.id || '',
            success,
            ipAddress: String(req.ip || '').slice(0, 64),
        });
        await auditLog.save(options.session ? { session: options.session } : {});
    } catch (error) {
        console.error('[Audit] Unable to persist administrative event:', {
            event,
            message: error.message,
        });
        if (options.throwOnError) throw error;
    }
}

module.exports = writeAdminAuditLog;
