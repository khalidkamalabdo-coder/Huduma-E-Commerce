const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

const configuredAdminEmail = () => {
    const configuredEmail = normalizeEmail(
        process.env.ADMIN_EMAIL || process.env.SUPER_ADMIN_EMAIL
    );
    return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@gmail\.com$/.test(configuredEmail)
        ? configuredEmail
        : '';
};

const isSuperAdmin = (user, authProvider) => {
    const ownerEmail = configuredAdminEmail();
    return Boolean(
        ownerEmail &&
        user &&
        user.role === 'admin' &&
        normalizeEmail(user.email) === ownerEmail &&
        typeof user.googleId === 'string' &&
        user.googleId &&
        String(authProvider || '').toLowerCase() === 'google'
    );
};

const requireSuperAdmin = (req, res, next) => {
    if (!configuredAdminEmail()) {
        return res.status(503).json({
            message: 'Super Admin access is not configured. Set ADMIN_EMAIL to the authorized Gmail address on the backend.',
        });
    }

    if (!isSuperAdmin(req.user, req.authProvider)) {
        console.warn('[Security] Blocked non-owner access to Super Admin API.', {
            userId: req.user?._id?.toString(),
            role: req.user?.role,
            authProvider: req.authProvider || 'unknown',
            path: req.originalUrl,
        });
        return res.status(403).json({ message: 'Owner access is required.' });
    }

    return next();
};

module.exports = { configuredAdminEmail, isSuperAdmin, requireSuperAdmin };
