// controllers/authController.js
const Staff = require('../models/Staff');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const sendOTPEmail = require('../utils/sendEmail');
const normalizeRole = require('../utils/roles');
const JWT_SECRET = require('../utils/jwtSecret');
const { setAuthCookie } = require('../utils/authCookie');
const { configuredAdminEmail, isSuperAdmin } = require('../utils/superAdmin');
const writeAdminAuditLog = require('../utils/writeAdminAuditLog');

const generateOTP = () => crypto.randomInt(100000, 1000000).toString();

// The SYSTEM_ADMIN_EMAIL account is the built-in marketplace administrator.
// It authenticates with email + password + OTP and is forced to the "admin"
// role by the server, never by client input.
const configuredSystemAdminEmail = () =>
    String(process.env.SYSTEM_ADMIN_EMAIL || '').trim().toLowerCase();

const isSystemAdminEmail = (email) => {
    const adminEmail = configuredSystemAdminEmail();
    return Boolean(adminEmail) && String(email || '').trim().toLowerCase() === adminEmail;
};

// Registration Controller
exports.registerStaff = async(req, res) => {
    try {
        const { password, name, role } = req.body;
        const normalizedEmail = String(req.body.email || '').trim().toLowerCase();
        const isSystemAdmin = isSystemAdminEmail(normalizedEmail);

        if (normalizedEmail && normalizedEmail === configuredAdminEmail()) {
            return res.status(403).json({
                message: 'The configured administrator must sign in with Google. Administrator access must be provisioned separately.',
            });
        }
        if (!normalizedEmail || !password) {
            return res.status(400).json({ message: 'Email and password are required' });
        }

        const userExists = await Staff.findOne({ email: normalizedEmail });
        if (userExists) {
            if (userExists.isVerified) {
                return res.status(409).json({ message: 'An account with this email already exists. Please sign in.' });
            }

            const passwordMatches = userExists.password &&
                await bcrypt.compare(password, userExists.password);
            if (!passwordMatches) {
                return res.status(409).json({
                    message: 'An unverified account with this email already exists. Sign in with its password or use the original registration details to resend verification.',
                });
            }

            const otp = generateOTP();
            userExists.otp = otp;
            userExists.otpExpiry = Date.now() + 10 * 60 * 1000;
            userExists.otpAttempts = 0;
            if (isSystemAdmin && normalizeRole(userExists.role) !== 'admin') {
                userExists.role = 'admin';
            } else if (!isSystemAdmin) {
                userExists.role = 'buyer';
            }
            await userExists.save();

            if (process.env.NODE_ENV !== 'test') {
                await sendOTPEmail(normalizedEmail, otp);
            }

            return res.status(200).json({
                message: 'A new verification code has been sent.',
                requiresOTP: true,
                email: userExists.email,
            });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);
        const otp = generateOTP();

        const requestedRole = normalizeRole(role);
        const assignedRole = isSystemAdmin
            ? 'admin'
            : 'buyer';

        const newStaff = new Staff({
            email: normalizedEmail,
            password: hashedPassword,
            name: name || 'New User',
            department: 'Marketplace',
            role: assignedRole,
            otp: otp,
            otpExpiry: Date.now() + 10 * 60 * 1000, // 10 minutes
            otpAttempts: 0
        });

        await newStaff.save();

        if (process.env.NODE_ENV !== 'test') {
            await sendOTPEmail(normalizedEmail, otp);
        }

        res.status(201).json({
            message: 'Registration successful. Please verify your OTP.',
            requiresOTP: true,
            email: newStaff.email
        });
    } catch (error) {
        console.error('Error in register route:', error);
        if (error.code === 11000) {
            return res.status(409).json({
                message: 'An account with this email already exists. Please sign in or request a new verification code.',
            });
        }
        if (error.code?.startsWith('OTP_EMAIL_')) {
            return res.status(503).json({ message: error.message });
        }
        res.status(500).json({ message: 'Server error during registration' });
    }
};

// Login Controller
exports.loginStaff = async(req, res) => {
    try {
        const normalizedEmail = String(req.body.email || '').trim().toLowerCase();
        const { password } = req.body;

        if (normalizedEmail && normalizedEmail === configuredAdminEmail()) {
            return res.status(403).json({
                message: 'The configured administrator must sign in with Google.',
            });
        }

        if (!normalizedEmail || !password) {
            return res.status(400).json({ message: 'Email and password are required' });
        }

        const staff = await Staff.findOne({ email: normalizedEmail });
        if (!staff) {
            const isConfiguredOwnerEmail = normalizedEmail &&
                normalizedEmail === String(process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
            if (isConfiguredOwnerEmail) {
                await writeAdminAuditLog(req, 'OWNER_LOGIN_FAILED', { reason: 'account_not_found' }, {}, false);
                return res.status(401).json({
                    message: 'No account exists for the configured owner email yet. Create an account with this exact email, verify the code sent to that inbox, then sign in.',
                });
            }
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        const isMatch = staff.password && await bcrypt.compare(password, staff.password);
        if (!isMatch) {
            if (isSuperAdmin(staff)) {
                await writeAdminAuditLog(req, 'OWNER_LOGIN_FAILED', { reason: 'invalid_credentials' }, {
                    type: 'Staff',
                    id: staff._id.toString(),
                    }, false);
            }
            return res.status(401).json({
                message: staff.password
                    ? 'Invalid credentials'
                    : 'This account uses social sign-in. Continue with the provider used to create it.',
            });
        }
        if (staff.isActive === false) {
            return res.status(403).json({ message: 'This account has been disabled.' });
        }

        // SYSTEM_ADMIN_EMAIL is always the administrator, regardless of the
        // role stored when the account was first created.
        staff.role = isSystemAdminEmail(normalizedEmail)
            ? 'admin'
            : normalizeRole(staff.role);
        const otp = generateOTP();
        staff.otp = otp;
        staff.otpExpiry = Date.now() + 10 * 60 * 1000;
        staff.otpAttempts = 0;
        await staff.save();

        if (process.env.NODE_ENV !== 'test') {
            await sendOTPEmail(staff.email, otp);
        }

        res.status(200).json({
            message: 'Credentials valid. OTP sent to email.',
            requiresOTP: true,
            email: staff.email
        });
    } catch (error) {
        console.error('Error in login route:', error);
        if (error.code?.startsWith('OTP_EMAIL_')) {
            return res.status(503).json({ message: error.message });
        }
        res.status(500).json({ message: 'Server error during login' });
    }
};

// OTP Verification Controller
exports.verifyOTP = async(req, res) => {
    try {
        const email = String(req.body.email || '').trim().toLowerCase();
        const { otp } = req.body;

        if (email && email === configuredAdminEmail()) {
            return res.status(403).json({
                error: 'The configured administrator must sign in with Google.',
            });
        }

        const staff = await Staff.findOne({ email });
        if (!staff || !staff.otp) {
            return res.status(400).json({ error: 'Invalid OTP' });
        }

        if (!staff.otpExpiry || staff.otpExpiry.getTime() < Date.now()) {
            return res.status(400).json({ error: 'OTP has expired' });
        }

        if (typeof otp !== 'string' || staff.otp !== otp) {
            const attempts = staff.otpAttempts || 0;
            const update = attempts >= 4
                ? { $set: { otp: null, otpExpiry: null, otpAttempts: 5 } }
                : { $inc: { otpAttempts: 1 } };
            const attemptFilter = attempts === 0
                ? { $or: [{ otpAttempts: 0 }, { otpAttempts: { $exists: false } }] }
                : { otpAttempts: attempts };
            await Staff.updateOne(
                { _id: staff._id, otp: staff.otp, ...attemptFilter },
                update
            );
            return res.status(400).json({ error: 'Invalid OTP' });
        }

        const verifiedStaff = await Staff.findOneAndUpdate(
            {
                _id: staff._id,
                otp,
                otpExpiry: { $gt: new Date() },
                $or: [
                    { otpAttempts: { $lt: 5 } },
                    { otpAttempts: { $exists: false } },
                ],
            },
            {
                $set: {
                    otp: null,
                    otpExpiry: null,
                    isVerified: true,
                    // SYSTEM_ADMIN_EMAIL is promoted to administrator at verification time.
                    role: isSystemAdminEmail(email) ? 'admin' : normalizeRole(staff.role),
                    otpAttempts: 0,
                    lastLoginAt: new Date(),
                },
                $inc: { loginCount: 1 },
            },
            { new: true }
        );
        if (!verifiedStaff) {
            return res.status(400).json({ error: 'Invalid OTP or too many attempts' });
        }

        if (req.session) {
            req.session.userId = verifiedStaff._id.toString();
        }

        // Include role directly into JWT token payload
        const token = jwt.sign({
            id: verifiedStaff._id,
            role: verifiedStaff.role,
            tokenVersion: verifiedStaff.tokenVersion || 0,
        }, JWT_SECRET, { expiresIn: '1d' });
        setAuthCookie(res, token);

        res.status(200).json({
            message: 'Authentication successful',
            token,
            user: {
                id: verifiedStaff._id,
                email: verifiedStaff.email,
                name: verifiedStaff.name,
                role: verifiedStaff.role,
                isSuperAdmin: isSystemAdminEmail(email) || isSuperAdmin(verifiedStaff, undefined),
            }
        });
    } catch (error) {
        console.error('Error in verify route:', error);
        res.status(500).json({ error: 'Server error during verification' });
    }
};