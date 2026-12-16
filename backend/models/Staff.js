// models/Staff.js
const mongoose = require('mongoose');

const staffSchema = new mongoose.Schema({
    email: {
        type: String,
        required: [true, 'Email is required'],
        unique: true,
        lowercase: true,
        trim: true
    },
    phone: {
        type: String,
        trim: true,
        maxlength: 20,
        default: ''
    },
    password: {
        type: String,
        required: false
    },
    googleId: {
        type: String,
        unique: true,
        sparse: true
    },
    facebookId: {
        type: String,
        unique: true,
        sparse: true
    },
    linkedinId: {
        type: String,
        unique: true,
        sparse: true
    },
    githubId: {
        type: String,
        unique: true,
        sparse: true
    },
    tiktokId: {
        type: String,
        unique: true,
        sparse: true
    },
    name: {
        type: String,
        default: 'New User',
        trim: true
    },
    avatar: {
        type: String,
        trim: true,
        maxlength: 2048,
        default: ''
    },
    department: {
        type: String,
        default: 'Unassigned'
    },
    role: {
        type: String,
        enum: {
            values: ['admin', 'buyer', 'seller'],
            message: '{VALUE} is not a valid role'
        },
        default: 'buyer'
    },
    checkedIn: {
        type: Boolean,
        default: false
    },
    otp: {
        type: String,
        default: null
    },
    otpExpiry: {
        type: Date,
        default: null
    },
    otpAttempts: {
        type: Number,
        default: 0,
        min: 0,
        max: 5
    },
    passwordResetOtpHash: {
        type: String,
        default: null,
        select: false
    },
    passwordResetOtpExpiresAt: {
        type: Date,
        default: null,
        select: false
    },
    passwordResetOtpAttempts: {
        type: Number,
        default: 0,
        min: 0,
        max: 5,
        select: false
    },
    isVerified: {
        type: Boolean,
        default: false
    },
    isActive: {
        type: Boolean,
        default: true
    },
    tokenVersion: {
        type: Number,
        default: 0,
        min: 0
    },
    wishlistProductIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Product'
    }],
    deliveryAddresses: [{
        label: { type: String, trim: true, maxlength: 40 },
        recipientName: { type: String, trim: true, maxlength: 120, required: true },
        phone: { type: String, trim: true, maxlength: 20, required: true },
        addressLine: { type: String, trim: true, maxlength: 200, required: true },
        city: { type: String, trim: true, maxlength: 80, required: true },
        county: { type: String, trim: true, maxlength: 80, required: true },
        isDefault: { type: Boolean, default: false }
    }],
    lastLoginAt: {
        type: Date,
        default: null
    },
    loginCount: {
        type: Number,
        default: 0,
        min: 0
    }
}, { timestamps: true });

staffSchema.index({ role: 1, isActive: 1 });

module.exports = mongoose.model('Staff', staffSchema);