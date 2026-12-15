// middleware/authMiddleware.js
const jwt = require('jsonwebtoken');
const Staff = require('../models/Staff');
const normalizeRole = require('../utils/roles');
const JWT_SECRET = require('../utils/jwtSecret');

// Layer 1 & 2: Authenticate Identity
exports.protect = async(req, res, next) => {
    let token;
    req.authProvider = req.isAuthenticated && req.isAuthenticated()
        ? req.session?.authProvider
        : undefined;

    if (
        req.headers.authorization &&
        req.headers.authorization.startsWith('Bearer')
    ) {
        token = req.headers.authorization.split(' ')[1];
    }
    token = token || req.cookies?.auth_token;

    if (!token) {
        return res.status(401).json({ message: 'Not authorized, no token provided' });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.authProvider = decoded.authProvider;

        // Fetch current user details excluding password to keep req.user fresh
        const currentUser = await Staff.findById(decoded.id).select('-password -otp -otpExpiry -otpAttempts');
        if (!currentUser) {
            return res.status(401).json({ message: 'User belonging to this token no longer exists' });
        }
        if (currentUser.isActive === false) {
            return res.status(403).json({ message: 'This account has been disabled.' });
        }
        if (Number(decoded.tokenVersion || 0) !== Number(currentUser.tokenVersion || 0)) {
            return res.status(401).json({ message: 'This session has been revoked. Please sign in again.' });
        }

        currentUser.role = normalizeRole(currentUser.role);
        req.user = currentUser;
        next();
    } catch (error) {
        return res.status(401).json({ message: 'Token is invalid or expired' });
    }
};

// RBAC Middleware: Authorize Roles
exports.authorize = (...allowedRoles) => {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                message: `Forbidden: Role '${req.user ? req.user.role : 'Guest'}' lacks access permission`
            });
        }
        next();
    };
};