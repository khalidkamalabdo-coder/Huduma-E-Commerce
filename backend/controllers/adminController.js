const mongoose = require('mongoose');
const Staff = require('../models/Staff');
const SellerApplication = require('../models/SellerApplication');
const CommissionLedger = require('../models/CommissionLedger');
const writeAdminAuditLog = require('../utils/writeAdminAuditLog');

const isTransactionUnavailable = (error) => (
    /Transaction numbers are only allowed on a replica set member or mongos|transactions? (?:are|is) not supported by this deployment/i
        .test(error?.message || '')
);

const getSellerApplications = async (req, res) => {
    try {
        const status = String(req.query.status || 'all');
        const query = status === 'all' ? {} : { status };
        const applications = await SellerApplication.find(query)
            .populate('applicant', 'name email role isActive isVerified')
            .populate('reviewedBy', 'name email')
            .sort({ submittedAt: -1, createdAt: -1 })
            .lean();
        return res.json({ data: applications });
    } catch (error) {
        console.error('Error loading seller applications:', error);
        return res.status(500).json({ message: 'Unable to load seller applications.' });
    }
};

const reviewSellerApplication = async (req, res) => {
    let session;
    try {
        if (!mongoose.isValidObjectId(req.params.applicationId)) {
            return res.status(400).json({ message: 'Invalid seller application ID.' });
        }
        const status = String(req.body?.status || '');
        if (!['under_review', 'approved', 'rejected', 'suspended'].includes(status)) {
            return res.status(400).json({ message: 'Choose under_review, approved, rejected, or suspended.' });
        }
        let application;
        let replayed = false;
        const reviewNote = String(req.body?.reviewNote || '').trim().slice(0, 2000);

        session = await mongoose.startSession();
        await session.withTransaction(async () => {
            application = await SellerApplication.findById(req.params.applicationId).session(session);
            if (!application) {
                throw Object.assign(new Error('Seller application not found.'), { status: 404 });
            }
            if (application.applicant.toString() === String(req.user._id)) {
                throw Object.assign(new Error('Administrators cannot review their own seller applications.'), { status: 403 });
            }
            const applicant = await Staff.findById(application.applicant).session(session);
            if (!applicant) {
                throw Object.assign(new Error('Applicant account not found.'), { status: 404 });
            }

            replayed = status === 'approved' &&
                application.status === 'approved' &&
                applicant.role === 'seller';
            if (replayed) return;

            application.status = status;
            application.reviewNote = reviewNote;
            application.reviewedBy = req.user._id;
            application.reviewedAt = new Date();
            await application.save({ session });

            if (status === 'approved') {
                applicant.role = 'seller';
                applicant.isActive = true;
                await applicant.save({ session });
            } else if (applicant.role === 'seller') {
                applicant.role = 'buyer';
                await applicant.save({ session });
            }

            if (!replayed) {
                await writeAdminAuditLog(req, 'SELLER_APPLICATION_REVIEWED', {
                    status,
                    sellerType: application.sellerType,
                    reviewNote: application.reviewNote,
                }, { type: 'SellerApplication', id: application._id.toString() }, true, {
                    session,
                    throwOnError: true,
                });
            }
        });

        await application.populate('applicant');
        return res.json({ data: application, replayed });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        if (isTransactionUnavailable(error)) {
            return res.status(503).json({
                message: 'Seller application reviews require a MongoDB replica set or sharded cluster with transaction support. No changes were committed.',
            });
        }
        console.error('Error reviewing seller application:', error);
        return res.status(500).json({
            message: 'Unable to confirm the seller review. Check application status before retrying.',
        });
    } finally {
        if (session) {
            try {
                await session.endSession();
            } catch (error) {
                console.error('Error closing seller application review session:', error);
            }
        }
    }
};

const getCommissionLedger = async (req, res) => {
    try {
        const entries = await CommissionLedger.find()
            .populate('order')
            .populate('buyer', 'name email')
            .populate('seller', 'name email')
            .sort({ recordedAt: -1 })
            .limit(1000)
            .lean();
        return res.json({ data: entries });
    } catch (error) {
        console.error('Error loading admin commission ledger:', error);
        return res.status(500).json({ message: 'Unable to load commission records.' });
    }
};

module.exports = {
    getSellerApplications,
    reviewSellerApplication,
    getCommissionLedger,
};
