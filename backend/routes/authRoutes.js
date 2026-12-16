// routes/authRoutes.js
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Staff = require('../models/Staff');
const OAuthLoginGrant = require('../models/OAuthLoginGrant');
const {
    registerStaff,
    loginStaff,
    verifyOTP,
    requestPasswordReset,
    resetPassword,
} = require('../controllers/authController');
const { protect, authorize } = require('../middleware/authMiddleware');
const createRateLimiter = require('../middleware/rateLimit');
const requireAdminAccess = require('../middleware/adminMiddleware');
const sellerRoutes = require('./sellerRoutes');
const adminRoutes = require('./adminRoutes');
const normalizeRole = require('../utils/roles');
const JWT_SECRET = require('../utils/jwtSecret');
const { setAuthCookie, clearAuthCookie } = require('../utils/authCookie');
const {
    configuredAdminEmail,
    isSuperAdmin,
    requireSuperAdmin,
} = require('../utils/superAdmin');
const writeAdminAuditLog = require('../utils/writeAdminAuditLog');
const AdminAuditLog = require('../models/AdminAuditLog');
const MarketplaceSettings = require('../models/MarketplaceSettings');
const MarketplaceCategory = require('../models/MarketplaceCategory');
const {
    getDefaultHomepageSections,
    normalizeHomepageBanners,
    normalizeHomepageHero,
    normalizeHomepageSections,
    resolveHomepageHero,
} = require('../utils/homepageCms');
const { getEligibleHomepageProductFilter } = require('../utils/homepageHero');
const SellerApplication = require('../models/SellerApplication');

// The SYSTEM_ADMIN_EMAIL account is the built-in marketplace administrator.
// It authenticates with email + password + OTP and is forced to the "admin"
// role by the server, never by client input.
const configuredSystemAdminEmail = () =>
    String(process.env.SYSTEM_ADMIN_EMAIL || '').trim().toLowerCase();

const isSystemAdminEmail = (email) => {
    const adminEmail = configuredSystemAdminEmail();
    return Boolean(adminEmail) && String(email || '').trim().toLowerCase() === adminEmail;
};

const passwordResetRequestLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 5,
    message: 'Too many password reset requests. Try again later.',
});
const passwordResetSubmitLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 10,
    message: 'Too many reset code attempts. Try again later.',
});

// Public Routes
router.post('/register', registerStaff);
router.post('/login', loginStaff);
router.post('/verify-otp', verifyOTP);
router.post('/forgot-password', passwordResetRequestLimiter, requestPasswordReset);
router.post('/reset-password', passwordResetSubmitLimiter, resetPassword);

router.post('/session', async (req, res, next) => {
    try {
        const { code } = req.body || {};
        let user;
        let authProvider;

        if (typeof code === 'string') {
            if (!/^[a-f0-9]{64}$/i.test(code)) {
                return res.status(400).json({ message: 'The social sign-in code is invalid.' });
            }

            const grant = await OAuthLoginGrant.findOneAndDelete({
                codeHash: crypto.createHash('sha256').update(code).digest('hex'),
                browserSessionHash: typeof req.sessionID === 'string'
                    ? crypto.createHash('sha256').update(req.sessionID).digest('hex')
                    : '',
                expiresAt: { $gt: new Date() },
            });

            if (!grant) {
                return res.status(401).json({ message: 'The social sign-in code is invalid or has expired. Please try again.' });
            }

            user = await Staff.findById(grant.userId);
            authProvider = grant.provider;
        } else if (req.isAuthenticated && req.isAuthenticated() && req.user) {
            user = req.user;
            authProvider = req.session?.authProvider;
        } else {
            return res.status(401).json({
                message: 'The social sign-in handoff code is missing. Return to login and start social sign-in again.',
            });
        }

        if (!user) {
            return res.status(401).json({ message: 'The account for this social sign-in could not be found.' });
        }
        if (
            String(user.email || '').trim().toLowerCase() === configuredAdminEmail() &&
            authProvider !== 'Google'
        ) {
            return res.status(403).json({
                message: 'The configured administrator must sign in with Google.',
            });
        }

        // SYSTEM_ADMIN_EMAIL is always the administrator, regardless of the
        // role stored when the account was first created.
        const isSystemAdmin = isSystemAdminEmail(user.email);
        const role = isSystemAdmin ? 'admin' : normalizeRole(user.role);
        const token = jwt.sign(
            { id: user._id, role, tokenVersion: user.tokenVersion || 0, authProvider },
            JWT_SECRET,
            { expiresIn: '1d' }
        );
        setAuthCookie(res, token);

        return res.status(200).json({
            token,
            user: {
                id: user._id,
                email: user.email,
                name: user.name,
                role,
                isSuperAdmin: isSystemAdmin || isSuperAdmin(user, authProvider),
            },
        });
    } catch (error) {
        return next(error);
    }
});

router.post('/logout', protect, async(req, res, next) => {
    try {
        await Staff.updateOne(
            { _id: req.user._id },
            { $inc: { tokenVersion: 1 } }
        );
        clearAuthCookie(res);
        res.clearCookie('connect.sid');
        if (req.session) {
            await new Promise((resolve, reject) => {
                req.session.destroy((error) => error ? reject(error) : resolve());
            });
        }
        return res.status(200).json({ message: 'Successfully logged out' });
    } catch (error) {
        return next(error);
    }
});

router.get('/me', protect, (req, res) => {
    const user = req.user.toObject();
    const isSystemAdmin = isSystemAdminEmail(user.email);
    res.status(200).json({
        user: {
            ...user,
            role: isSystemAdmin ? 'admin' : normalizeRole(user.role),
            isSuperAdmin: isSystemAdmin || isSuperAdmin(req.user, req.authProvider),
        },
    });
});

router.post('/change-password', protect, async (req, res, next) => {
    try {
        const { currentPassword, newPassword } = req.body || {};
        if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' ||
            newPassword.length < 8 || newPassword.length > 128) {
            return res.status(400).json({
                message: 'Enter your current password and a new password between 8 and 128 characters.',
            });
        }

        const account = await Staff.findById(req.user._id);
        if (!account?.password) {
            return res.status(400).json({
                message: 'This account does not have a password. Continue using its social sign-in provider.',
            });
        }
        if (!await bcrypt.compare(currentPassword, account.password)) {
            return res.status(400).json({ message: 'Your current password is incorrect.' });
        }
        if (currentPassword === newPassword) {
            return res.status(400).json({ message: 'Choose a new password different from your current password.' });
        }

        account.password = await bcrypt.hash(newPassword, await bcrypt.genSalt(10));
        account.tokenVersion = (account.tokenVersion || 0) + 1;
        await account.save();

        if (req.session) {
            await new Promise((resolve, reject) => {
                req.session.destroy((error) => error ? reject(error) : resolve());
            });
        }
        clearAuthCookie(res);
        res.clearCookie('connect.sid');
        return res.status(200).json({
            message: 'Password updated. Sign in again with your new password.',
        });
    } catch (error) {
        return next(error);
    }
});

// Administrative routes are bound to the single owner account configured on the server.
router.get('/admin/users', protect, requireAdminAccess, async(req, res) => {
    try {
        const users = await Staff.find()
            .select('_id email name role department isActive isVerified avatar lastLoginAt loginCount createdAt updatedAt')
            .lean();
        res.status(200).json({ users: users.map(user => {
            return {
                ...user,
                id: user._id.toString(),
                role: normalizeRole(user.role),
            };
        }) });
    } catch (err) {
        res.status(500).json({ message: 'Failed to fetch users' });
    }
});

router.patch('/admin/users/:userId/role', protect, requireAdminAccess, async(req, res) => {
    try {
        const { userId } = req.params;
        const { role } = req.body;
        const allowedRoles = ['admin', 'buyer', 'seller'];

        if (!mongoose.isValidObjectId(userId)) {
            return res.status(400).json({ message: 'Invalid user ID' });
        }

        if (!allowedRoles.includes(role)) {
            return res.status(400).json({ message: 'Role must be admin, buyer, or seller' });
        }

        if (userId === req.user.id && role !== 'admin') {
            return res.status(400).json({ message: 'You cannot change your own administrator role' });
        }

        const user = await Staff.findById(userId);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const currentRole = normalizeRole(user.role);
        if (currentRole === 'admin' && role !== 'admin') {
            const adminCount = await Staff.countDocuments({ role: 'admin' });
            if (adminCount <= 1) {
                return res.status(400).json({ message: 'The last administrator cannot be reassigned' });
            }
        }

        if (currentRole !== role) {
            user.tokenVersion = (user.tokenVersion || 0) + 1;
        }
        user.role = role;
        await user.save();
        await writeAdminAuditLog(req, 'USER_ROLE_UPDATED', { role }, {
            type: 'Staff',
            id: user._id.toString(),
        });

        res.status(200).json({
            message: 'User role updated successfully',
            user: {
                id: user.id,
                email: user.email,
                role: user.role
            }
        });
    } catch (err) {
        console.error('Error updating user role:', err);
        res.status(500).json({ message: 'Failed to update user role' });
    }
});

router.get('/marketplace/access', protect, authorize('buyer', 'seller', 'admin'), (req, res) => {
    res.json({ message: 'Marketplace access granted' });
});

const getMarketplaceProfile = (req, res) => {
    res.json({ message: `Access granted for ${req.user.role}`, user: req.user });
};

router.get(['/buyer/profile', '/student/profile'], protect, authorize('buyer', 'seller', 'admin'), getMarketplaceProfile);

router.get('/seller/application', protect, async (req, res) => {
    try {
        const application = await SellerApplication.findOne({ applicant: req.user._id }).lean();
        return res.json({ data: application || null });
    } catch (error) {
        console.error('Error loading seller application:', error);
        return res.status(500).json({ message: 'Unable to load your seller application.' });
    }
});

router.put('/seller/application', protect, async (req, res) => {
    try {
        const role = normalizeRole(req.user.role);
        if (role === 'admin') {
            return res.status(403).json({ message: 'Administrator accounts cannot submit seller applications.' });
        }

        const sellerType = String(req.body?.sellerType || '');
        if (!['business', 'trade_partner'].includes(sellerType)) {
            return res.status(400).json({ message: 'Choose Business Seller or Trade Partner.' });
        }
        const stringField = (name, max) => {
            const value = String(req.body?.[name] || '').trim();
            if (value.length > max) throw Object.assign(new Error(`${name} must be ${max} characters or fewer.`), { status: 400 });
            return value;
        };
        const categories = Array.isArray(req.body?.categories)
            ? req.body.categories.map((value) => String(value).trim()).filter(Boolean).slice(0, 20)
            : [];
        const documents = Array.isArray(req.body?.documents)
            ? req.body.documents
                .filter((document) => document && typeof document.name === 'string' && typeof document.url === 'string')
                .map((document) => ({
                    name: String(document.name).trim().slice(0, 160),
                    url: String(document.url).trim().slice(0, 2048),
                }))
                .filter((document) => document.name && document.url)
                .slice(0, 10)
            : [];

        const payload = {
            sellerType,
            businessName: stringField('businessName', 160),
            businessEmail: stringField('businessEmail', 160),
            businessPhone: stringField('businessPhone', 40),
            businessType: stringField('businessType', 120),
            registrationNumber: stringField('registrationNumber', 120),
            taxNumber: stringField('taxNumber', 120),
            location: stringField('location', 200),
            representativeName: stringField('representativeName', 120),
            representativePhone: stringField('representativePhone', 40),
            experience: stringField('experience', 1000),
            categories,
            documents,
        };
        if (!payload.businessName || !payload.businessEmail || !payload.businessPhone || !payload.location ||
            !payload.representativeName || !payload.representativePhone) {
            return res.status(400).json({ message: 'Complete the required business and representative information.' });
        }

        const existing = await SellerApplication.findOne({ applicant: req.user._id });
        if (role === 'seller' && existing?.status === 'approved') {
            return res.status(409).json({ message: 'This account is already approved as a seller.' });
        }
        if (existing && ['approved', 'under_review', 'pending'].includes(existing.status)) {
            return res.status(409).json({ message: `Your application is ${existing.status.replace('_', ' ')} and cannot be edited.` });
        }
        const application = await SellerApplication.findOneAndUpdate(
            { applicant: req.user._id },
            { $set: { ...payload, status: 'draft', reviewNote: '', submittedAt: null, reviewedBy: null, reviewedAt: null } },
            { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
        );
        await writeAdminAuditLog(req, 'SELLER_APPLICATION_SAVED', { sellerType }, {
            type: 'SellerApplication', id: application._id.toString(),
        });
        return res.json({ data: application });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error('Error saving seller application:', error);
        return res.status(500).json({ message: 'Unable to save the seller application.' });
    }
});

router.post('/seller/application/submit', protect, async (req, res) => {
    try {
        const role = normalizeRole(req.user.role);
        if (!['buyer', 'seller'].includes(role)) {
            return res.status(409).json({ message: 'This account cannot submit a seller application.' });
        }
        const application = await SellerApplication.findOne({ applicant: req.user._id });
        if (!application) return res.status(404).json({ message: 'Save your seller application before submitting it.' });
        if (['approved', 'under_review', 'pending'].includes(application.status)) {
            return res.status(409).json({ message: `Your application is already ${application.status.replace('_', ' ')}.` });
        }
        application.status = 'pending';
        application.submittedAt = new Date();
        application.reviewedBy = null;
        application.reviewedAt = null;
        await application.save();
        await writeAdminAuditLog(req, 'SELLER_APPLICATION_SUBMITTED', { sellerType: application.sellerType }, {
            type: 'SellerApplication', id: application._id.toString(),
        });
        return res.json({ data: application });
    } catch (error) {
        console.error('Error submitting seller application:', error);
        return res.status(500).json({ message: 'Unable to submit the seller application.' });
    }
});

router.patch('/admin/users/:userId/status', protect, requireAdminAccess, async (req, res) => {
    try {
        const { userId } = req.params;
        const { isActive } = req.body || {};
        if (!mongoose.isValidObjectId(userId)) {
            return res.status(400).json({ message: 'Invalid user ID.' });
        }
        if (typeof isActive !== 'boolean') {
            return res.status(400).json({ message: 'isActive must be a boolean.' });
        }
        if (userId === req.user.id && !isActive) {
            return res.status(400).json({ message: 'You cannot disable your own owner account.' });
        }

        const target = await Staff.findById(userId);
        if (!target) {
            return res.status(404).json({ message: 'User not found.' });
        }
        target.isActive = isActive;
        if (!isActive) target.tokenVersion = (target.tokenVersion || 0) + 1;
        await target.save();
        await writeAdminAuditLog(req, isActive ? 'USER_ACTIVATED' : 'USER_DISABLED', {}, {
            type: 'Staff',
            id: target._id.toString(),
        });
        return res.json({
            message: `User ${isActive ? 'activated' : 'disabled'} successfully.`,
            user: { id: target.id, email: target.email, role: normalizeRole(target.role), isActive: target.isActive },
        });
    } catch (error) {
        console.error('Error changing user status:', error);
        return res.status(500).json({ message: 'Unable to update user status.' });
    }
});

router.post('/admin/users/:userId/revoke-sessions', protect, requireAdminAccess, async (req, res) => {
    try {
        const { userId } = req.params;
        if (!mongoose.isValidObjectId(userId)) {
            return res.status(400).json({ message: 'Invalid user ID.' });
        }
        if (userId === req.user.id) {
            return res.status(400).json({ message: 'Use the password and sign-out controls to revoke your own session.' });
        }
        const user = await Staff.findByIdAndUpdate(
            userId,
            { $inc: { tokenVersion: 1 } },
            { new: true },
        ).select('email role tokenVersion');
        if (!user) {
            return res.status(404).json({ message: 'User not found.' });
        }
        await writeAdminAuditLog(req, 'USER_SESSIONS_REVOKED', {}, {
            type: 'Staff',
            id: user._id.toString(),
        });
        return res.json({ message: 'User sessions revoked.' });
    } catch (error) {
        console.error('Error revoking user sessions:', error);
        return res.status(500).json({ message: 'Unable to revoke user sessions.' });
    }
});

router.get('/admin/stats', protect, requireAdminAccess, async (req, res) => {
    try {
        const Product = mongoose.model('Product');
        const Order = mongoose.model('Order');
        const Payment = mongoose.model('Payment');
        const [
            total,
            active,
            verified,
            roles,
            products,
            activeProducts,
            lowStockProducts,
            orderCounts,
            revenue,
        ] = await Promise.all([
            Staff.countDocuments(),
            Staff.countDocuments({ isActive: { $ne: false } }),
            Staff.countDocuments({ isVerified: true }),
            Staff.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
            Product.countDocuments({}),
            Product.countDocuments({ isActive: { $ne: false } }),
            Product.countDocuments({
                isActive: { $ne: false },
                publicationStatus: { $ne: 'draft' },
                visibility: { $ne: 'hidden' },
                $or: [
                    { stock: { $lte: 5 } },
                    { variants: { $elemMatch: { stock: { $lte: 5 } } } },
                ],
            }),
            Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
            Payment.aggregate([
                { $match: { status: 'completed' } },
                { $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
            ]),
        ]);
        const roleCounts = Object.fromEntries(roles.map((entry) => [normalizeRole(entry._id), entry.count]));
        const orderStats = Object.fromEntries(orderCounts.map((entry) => [entry._id, entry.count]));
        const collected = revenue[0] || { amount: 0, count: 0 };
        return res.json({
            total,
            active,
            verified,
            online: null,
            roles: roleCounts,
            products: {
                total: products,
                active: activeProducts,
                inactive: products - activeProducts,
                lowStock: lowStockProducts,
            },
            orders: {
                total: Object.values(orderStats).reduce((sum, count) => sum + count, 0),
                pending: orderStats.pending || 0,
                processing: orderStats.processing || 0,
                shipped: orderStats.shipped || 0,
                delivered: orderStats.delivered || 0,
                cancelled: orderStats.cancelled || 0,
            },
            revenue: { total: collected.amount, completedPayments: collected.count },
        });
    } catch (error) {
        console.error('Error loading admin statistics:', error);
        return res.status(500).json({ message: 'Unable to load administration statistics.' });
    }
});

router.get('/admin/audit-logs', protect, requireSuperAdmin, async (req, res) => {
    try {
        const requestedLimit = Number.parseInt(req.query.limit, 10);
        const limit = Number.isInteger(requestedLimit) ? Math.min(200, Math.max(1, requestedLimit)) : 100;
        const logs = await AdminAuditLog.find()
            .populate('actor', 'name email role')
            .sort({ createdAt: -1 })
            .limit(limit)
            .lean();
        return res.json({
            logs: logs.map((log) => ({
                ...log,
                id: log._id.toString(),
                user: log.actor,
            })),
        });
    } catch (error) {
        console.error('Error loading admin audit logs:', error);
        return res.status(500).json({ message: 'Unable to load audit logs.' });
    }
});

router.get('/admin/payments', protect, requireAdminAccess, async (req, res) => {
    try {
        const Payment = mongoose.model('Payment');
        const filters = {};
        if (req.query.userId) {
            if (!mongoose.isValidObjectId(req.query.userId)) {
                return res.status(400).json({ message: 'Invalid user ID.' });
            }
            filters.user = req.query.userId;
        }
        const allowedStatuses = ['initiating', 'pending', 'completed', 'failed'];
        if (req.query.status && req.query.status !== 'all') {
            if (!allowedStatuses.includes(req.query.status)) {
                return res.status(400).json({ message: 'Invalid payment status filter.' });
            }
            filters.status = req.query.status;
        }
        if (req.query.from || req.query.to) {
            filters.createdAt = {};
            if (req.query.from) {
                const from = new Date(`${req.query.from}T00:00:00.000Z`);
                if (Number.isNaN(from.getTime())) return res.status(400).json({ message: 'Invalid start date.' });
                filters.createdAt.$gte = from;
            }
            if (req.query.to) {
                const to = new Date(`${req.query.to}T23:59:59.999Z`);
                if (Number.isNaN(to.getTime())) return res.status(400).json({ message: 'Invalid end date.' });
                filters.createdAt.$lte = to;
            }
        }
        if (req.query.search) {
            const search = String(req.query.search).trim().slice(0, 100);
            const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            filters.$or = [
                { phoneNumber: { $regex: escaped, $options: 'i' } },
                { mpesaReceiptNumber: { $regex: escaped, $options: 'i' } },
                { checkoutRequestId: { $regex: escaped, $options: 'i' } },
                { merchantRequestId: { $regex: escaped, $options: 'i' } },
            ];
        }
        const requestedLimit = Number.parseInt(req.query.limit, 10);
        const limit = Number.isInteger(requestedLimit) ? Math.min(200, Math.max(1, requestedLimit)) : 100;
        const [payments, total] = await Promise.all([
            Payment.find(filters)
                .populate('user', 'name email')
                .populate('order', 'productName status')
                .sort({ createdAt: -1 })
                .limit(limit)
                .lean(),
            Payment.countDocuments(filters),
        ]);
        return res.json({
            payments: payments.map((payment) => ({
                ...payment,
                id: payment._id.toString(),
                initiatedAt: payment.createdAt,
                completedAt: payment.status === 'completed' ? payment.updatedAt : null,
            })),
            total,
        });
    } catch (error) {
        console.error('Error loading admin payments:', error);
        return res.status(500).json({ message: 'Unable to load payments.' });
    }
});

router.get('/admin/payments/:paymentId/receipt', protect, requireAdminAccess, async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.paymentId)) {
            return res.status(400).json({ message: 'Invalid payment ID.' });
        }
        const Payment = mongoose.model('Payment');
        const payment = await Payment.findById(req.params.paymentId).lean();
        if (!payment) return res.status(404).json({ message: 'Payment not found.' });
        if (payment.status !== 'completed') {
            return res.status(409).json({ message: 'A receipt is available only for completed payments.' });
        }
        const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
        })[character]);
        res.type('html').send(`<!doctype html><html><head><meta charset="utf-8"><title>Huduma payment receipt</title><style>body{font:16px system-ui,sans-serif;max-width:680px;margin:40px auto;padding:24px;color:#172033}h1{margin-bottom:4px}p{color:#64748b}table{width:100%;border-collapse:collapse;margin:24px 0}td{padding:12px;border-bottom:1px solid #ddd}td:first-child{color:#64748b}button{padding:10px 16px}@media print{button{display:none}}</style></head><body><h1>Huduma Market</h1><p>Payment receipt</p><table><tr><td>Amount</td><td>KES ${Number(payment.amount).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr><tr><td>Phone</td><td>${escapeHtml(payment.phoneNumber)}</td></tr><tr><td>M-Pesa receipt</td><td>${escapeHtml(payment.mpesaReceiptNumber || 'Not provided')}</td></tr><tr><td>Status</td><td>${escapeHtml(payment.status)}</td></tr><tr><td>Date</td><td>${escapeHtml(payment.updatedAt?.toISOString?.() || payment.createdAt?.toISOString?.() || '')}</td></tr></table><button onclick="window.print()">Print receipt</button></body></html>`);
    } catch (error) {
        console.error('Error generating admin payment receipt:', error);
        return res.status(500).json({ message: 'Unable to generate payment receipt.' });
    }
});

router.get('/admin/payments/stats', protect, requireAdminAccess, async (req, res) => {
    try {
        const Payment = mongoose.model('Payment');
        const now = new Date();
        const today = new Date(now);
        today.setHours(0, 0, 0, 0);
        const month = new Date(now.getFullYear(), now.getMonth(), 1);
        const [allTime, monthToDate, todayToDate, pendingCount, failedCount] = await Promise.all([
            Payment.aggregate([{ $match: { status: 'completed' } }, { $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
            Payment.aggregate([{ $match: { status: 'completed', createdAt: { $gte: month } } }, { $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
            Payment.aggregate([{ $match: { status: 'completed', createdAt: { $gte: today } } }, { $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
            Payment.countDocuments({ status: 'pending' }),
            Payment.countDocuments({ status: 'failed' }),
        ]);
        return res.json({
            allTimeAmount: allTime[0]?.amount || 0,
            allTimeCount: allTime[0]?.count || 0,
            monthAmount: monthToDate[0]?.amount || 0,
            monthCount: monthToDate[0]?.count || 0,
            todayAmount: todayToDate[0]?.amount || 0,
            todayCount: todayToDate[0]?.count || 0,
            pendingCount,
            failedCount,
        });
    } catch (error) {
        console.error('Error loading payment statistics:', error);
        return res.status(500).json({ message: 'Unable to load payment statistics.' });
    }
});

router.get('/admin/settings', protect, requireAdminAccess, async (req, res) => {
    try {
        const settings = await MarketplaceSettings.findOne({ key: 'marketplace' }).lean() ||
            new MarketplaceSettings().toObject();
        if (!Array.isArray(settings.homeBanners)) settings.homeBanners = [];
        if (!Array.isArray(settings.homeSections)) settings.homeSections = getDefaultHomepageSections();
        settings.homeHero = resolveHomepageHero(settings);
        return res.json({ settings });
    } catch (error) {
        console.error('Error loading marketplace settings:', error);
        return res.status(500).json({ message: 'Unable to load marketplace settings.' });
    }
});

router.get('/admin/homepage-products', protect, requireAdminAccess, async (req, res) => {
    try {
        const Product = mongoose.model('Product');
        const eligibleFilter = await getEligibleHomepageProductFilter();
        const search = String(req.query.search || '').trim().slice(0, 100);
        const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
        const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 50));
        let query = eligibleFilter;
        if (search) {
            const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query = {
                $and: [
                    eligibleFilter,
                    { $or: ['name', 'description', 'category', 'brand'].map((field) => ({ [field]: new RegExp(escapedSearch, 'i') })) },
                ],
            };
        }
        const selectedId = mongoose.isValidObjectId(req.query.selectedId)
            ? req.query.selectedId
            : null;
        const [products, total, selectedProduct] = await Promise.all([
            Product.find(query)
                .select('name description price discountPrice image category stock variants createdAt seller')
                .populate('seller', 'name username role')
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Product.countDocuments(query),
            selectedId
                ? Product.findOne({ _id: selectedId, ...eligibleFilter })
                    .select('name description price discountPrice image category stock variants createdAt seller')
                    .populate('seller', 'name username role')
                    .lean()
                : null,
        ]);
        return res.json({ products, selectedProduct, page, limit, total });
    } catch (error) {
        console.error('Error loading homepage hero products:', error);
        return res.status(500).json({ message: 'Unable to load homepage products.' });
    }
});

router.patch('/admin/settings', protect, requireAdminAccess, async (req, res) => {
    try {
        const allowedFields = [
            'marketplaceName',
            'currency',
            'taxRate',
            'shippingFee',
            'announcement',
            'homeBannerTitle',
            'homeBannerDescription',
            'logoUrl',
            'maintenanceMode',
            'marketplaceAvailable',
            'commissionRate',
            'commissionBasis',
            'homeBanners',
            'homeHero',
            'homeSections',
        ];
        const updates = {};
        for (const field of allowedFields) {
            if (Object.hasOwn(req.body || {}, field)) updates[field] = req.body[field];
        }
        if (Object.hasOwn(req.body || {}, 'homeBanners')) {
            const result = normalizeHomepageBanners(req.body.homeBanners);
            if (result.error) return res.status(400).json({ message: result.error });
            updates.homeBanners = result.value;
        }
        if (Object.hasOwn(req.body || {}, 'homeHero')) {
            const result = normalizeHomepageHero(req.body.homeHero);
            if (result.error) return res.status(400).json({ message: result.error });
            if (result.value.enabled && result.value.mode === 'product') {
                const Product = mongoose.model('Product');
                const eligibleFilter = await getEligibleHomepageProductFilter();
                const productIsEligible = await Product.exists({
                    _id: result.value.productId,
                    ...eligibleFilter,
                });
                if (!productIsEligible) {
                    return res.status(400).json({ message: 'Select an active, published product from an approved seller.' });
                }
            }
            updates.homeHero = result.value;
        }
        if (Object.hasOwn(req.body || {}, 'homeSections')) {
            const result = normalizeHomepageSections(req.body.homeSections);
            if (result.error) return res.status(400).json({ message: result.error });
            updates.homeSections = result.value;
        }
        if (!Object.keys(updates).length) {
            return res.status(400).json({ message: 'No supported settings were supplied.' });
        }
        const settings = await MarketplaceSettings.findOneAndUpdate(
            { key: 'marketplace' },
            { $set: { ...updates, updatedBy: req.user._id } },
            { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
        );
        await writeAdminAuditLog(req, 'MARKETPLACE_SETTINGS_UPDATED', { fields: Object.keys(updates) });
        const responseSettings = settings.toObject();
        responseSettings.homeHero = resolveHomepageHero(responseSettings);
        return res.json({ settings: responseSettings });
    } catch (error) {
        if (error.name === 'ValidationError') {
            return res.status(400).json({ message: error.message });
        }
        console.error('Error updating marketplace settings:', error);
        return res.status(500).json({ message: 'Unable to update marketplace settings.' });
    }
});

router.get('/admin/categories', protect, requireAdminAccess, async (req, res) => {
    try {
        const categories = await MarketplaceCategory.find().sort({ name: 1 }).lean();
        return res.json({ categories });
    } catch (error) {
        console.error('Error loading marketplace categories:', error);
        return res.status(500).json({ message: 'Unable to load categories.' });
    }
});

router.post('/admin/categories', protect, requireAdminAccess, async (req, res) => {
    try {
        const name = String(req.body?.name || '').trim();
        const image = String(req.body?.image || '').trim();
        if (!name || name.length > 80) {
            return res.status(400).json({ message: 'Category name is required and must be 80 characters or fewer.' });
        }
        const category = await MarketplaceCategory.create({ name, image });
        await writeAdminAuditLog(req, 'CATEGORY_CREATED', { name }, {
            type: 'MarketplaceCategory',
            id: category._id.toString(),
        });
        return res.status(201).json({ category });
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: 'That category already exists.' });
        if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
        console.error('Error creating marketplace category:', error);
        return res.status(500).json({ message: 'Unable to create category.' });
    }
});

router.patch('/admin/categories/:categoryId', protect, requireAdminAccess, async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.categoryId)) {
            return res.status(400).json({ message: 'Invalid category ID.' });
        }
        const updates = {};
        if (typeof req.body?.name === 'string') updates.name = req.body.name.trim();
        if (typeof req.body?.image === 'string') updates.image = req.body.image.trim();
        if (typeof req.body?.visible === 'boolean') updates.visible = req.body.visible;
        if (!Object.keys(updates).length || (updates.name !== undefined && (!updates.name || updates.name.length > 80))) {
            return res.status(400).json({ message: 'Provide a valid category name, image, or visibility.' });
        }
        const existingCategory = await MarketplaceCategory.findById(req.params.categoryId);
        if (!existingCategory) return res.status(404).json({ message: 'Category not found.' });
        const category = await MarketplaceCategory.findByIdAndUpdate(
            req.params.categoryId,
            { $set: updates },
            { new: true, runValidators: true },
        );
        if (updates.name && updates.name !== existingCategory.name) {
            const Product = mongoose.model('Product');
            await Product.updateMany({ category: existingCategory.name }, { $set: { category: updates.name } });
        }
        await writeAdminAuditLog(req, 'CATEGORY_UPDATED', { fields: Object.keys(updates) }, {
            type: 'MarketplaceCategory',
            id: category._id.toString(),
        });
        return res.json({ category });
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: 'That category already exists.' });
        if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
        console.error('Error updating marketplace category:', error);
        return res.status(500).json({ message: 'Unable to update category.' });
    }
});

router.delete('/admin/categories/:categoryId', protect, requireAdminAccess, async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.categoryId)) {
            return res.status(400).json({ message: 'Invalid category ID.' });
        }
        const category = await MarketplaceCategory.findById(req.params.categoryId);
        if (!category) return res.status(404).json({ message: 'Category not found.' });
        const Product = mongoose.model('Product');
        const linkedProducts = await Product.countDocuments({ category: category.name });
        if (linkedProducts) {
            return res.status(409).json({ message: 'This category is used by existing listings. Hide it instead of deleting it.' });
        }
        await category.deleteOne();
        await writeAdminAuditLog(req, 'CATEGORY_DELETED', { name: category.name }, {
            type: 'MarketplaceCategory',
            id: category._id.toString(),
        });
        return res.json({ message: 'Category deleted.' });
    } catch (error) {
        console.error('Error deleting marketplace category:', error);
        return res.status(500).json({ message: 'Unable to delete category.' });
    }
});

router.use(sellerRoutes);
router.use(adminRoutes);

module.exports = router;