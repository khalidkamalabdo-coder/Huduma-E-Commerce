const normalizeRole = require('../utils/roles');
const { isSuperAdmin } = require('../utils/superAdmin');

const systemAdminEmail = () =>
    String(process.env.SYSTEM_ADMIN_EMAIL || '').trim().toLowerCase();

const isSystemAdminEmail = (email) => {
    const configuredEmail = systemAdminEmail();
    return Boolean(configuredEmail) &&
        String(email || '').trim().toLowerCase() === configuredEmail;
};

module.exports = (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Authentication required.' });
    }
    if (
        isSuperAdmin(req.user, req.authProvider) ||
        normalizeRole(req.user.role) === 'admin' ||
        isSystemAdminEmail(req.user.email)
    ) {
        return next();
    }
    return res.status(403).json({ message: 'Forbidden: Administrator access required.' });
};
