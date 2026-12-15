const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const requireAdmin = require('../middleware/adminMiddleware');
const adminController = require('../controllers/adminController');

const router = express.Router();

router.get('/admin/seller-applications', protect, requireAdmin, adminController.getSellerApplications);
router.patch('/admin/seller-applications/:applicationId/review', protect, requireAdmin, adminController.reviewSellerApplication);
router.get('/admin/commission-ledger', protect, requireAdmin, adminController.getCommissionLedger);

module.exports = router;
