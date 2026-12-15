const express = require('express');
const { protect, authorize } = require('../middleware/authMiddleware');
const requireApprovedSellerOrOwner = require('../middleware/sellerMiddleware');
const normalizeRole = require('../utils/roles');
const sellerController = require('../controllers/sellerController');

const router = express.Router();

const requireApprovedSellerOrAdmin = (req, res, next) => {
    if (normalizeRole(req.user?.role) === 'admin') return next();
    return requireApprovedSellerOrOwner(req, res, next);
};

router.get('/products/manage', protect, authorize('seller', 'admin'), requireApprovedSellerOrAdmin, sellerController.manageProducts);
router.get('/courses/manage', protect, authorize('seller', 'admin'), requireApprovedSellerOrAdmin, sellerController.manageProducts);
router.get('/seller/commission-ledger', protect, authorize('seller', 'admin'), requireApprovedSellerOrAdmin, sellerController.getCommissionLedger);

module.exports = router;
