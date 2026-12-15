const CommissionLedger = require('../models/CommissionLedger');
const mongoose = require('mongoose');
const normalizeRole = require('../utils/roles');

const manageProducts = async (req, res) => {
    try {
        const Product = mongoose.model('Product');
        const pageValue = Number.parseInt(req.query.page, 10);
        const limitValue = Number.parseInt(req.query.limit, 10);
        const page = Number.isInteger(pageValue) ? Math.max(1, pageValue) : 1;
        const limit = Number.isInteger(limitValue) ? Math.min(100, Math.max(1, limitValue)) : 20;
        const filters = normalizeRole(req.user.role) === 'admin'
            ? {}
            : { seller: req.user._id };
        const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
        const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        if (escapedSearch) {
            const searchPattern = new RegExp(escapedSearch, 'i');
            filters.$or = [
                { name: searchPattern },
                { description: searchPattern },
                { category: searchPattern },
            ];
        }
        if (typeof req.query.category === 'string' && req.query.category.trim()) {
            filters.category = req.query.category.trim().slice(0, 80);
        }
        if (req.query.status === 'published') {
            filters.publicationStatus = 'published';
            filters.isActive = { $ne: false };
        } else if (req.query.status === 'draft') {
            filters.publicationStatus = 'draft';
        } else if (req.query.status === 'unavailable') {
            filters.isActive = false;
        }

        const [products, total] = await Promise.all([
            Product.find(filters)
                .populate('seller', 'name username')
                .sort({ updatedAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Product.countDocuments(filters),
        ]);
        return res.json({
            message: 'Product management access granted',
            data: products,
            pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        });
    } catch (error) {
        console.error('Error loading seller products:', error);
        return res.status(500).json({ message: 'Unable to load your products.' });
    }
};

const getCommissionLedger = async (req, res) => {
    try {
        const query = normalizeRole(req.user.role) === 'admin' ? {} : { seller: req.user._id };
        const entries = await CommissionLedger.find(query)
            .populate('order')
            .populate('buyer', 'name email')
            .populate('seller', 'name email')
            .sort({ recordedAt: -1 })
            .limit(500)
            .lean();
        const summary = entries.reduce((result, entry) => {
            result.grossMinor += Number(entry.grossAmountMinor || 0);
            result.commissionMinor += Number(entry.commissionAmountMinor || 0);
            result.netMinor += Number(entry.sellerNetAmountMinor || 0);
            return result;
        }, { grossMinor: 0, commissionMinor: 0, netMinor: 0 });
        return res.json({ data: entries, summary });
    } catch (error) {
        console.error('Error loading commission ledger:', error);
        return res.status(500).json({ message: 'Unable to load the commission ledger.' });
    }
};

module.exports = { manageProducts, getCommissionLedger };
