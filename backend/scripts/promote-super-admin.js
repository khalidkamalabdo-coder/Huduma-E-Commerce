const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const Staff = require('../models/Staff');
const { configuredAdminEmail } = require('../utils/superAdmin');

async function promoteConfiguredOwner() {
    if (process.argv[2] !== '--confirm') {
        throw new Error('Run this local utility with the --confirm flag.');
    }

    const ownerEmail = configuredAdminEmail();
    if (!ownerEmail) {
        throw new Error('ADMIN_EMAIL must be a valid Gmail address in backend/.env.');
    }
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI must be configured in backend/.env.');
    }

    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 8000 });
    const owner = await Staff.findOne({ email: ownerEmail });
    if (!owner) {
        throw new Error(`No existing account was found for the configured owner email (${ownerEmail}). Register that account first.`);
    }
    if (owner.isActive === false) {
        throw new Error('The configured owner account is disabled. Reactivate it before promotion.');
    }
    if (!owner.googleId || !owner.isVerified) {
        throw new Error('The configured owner must first complete Google sign-in before promotion.');
    }

    if (owner.role !== 'admin') {
        owner.role = 'admin';
        owner.tokenVersion = (owner.tokenVersion || 0) + 1;
        await owner.save();
    }

    console.log(`Configured owner account is an administrator: ${ownerEmail}`);
}

promoteConfiguredOwner()
    .catch((error) => {
        console.error(`[Owner promotion] ${error.message}`);
        process.exitCode = 1;
    })
    .finally(async () => {
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect();
        }
    });
