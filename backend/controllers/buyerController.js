const mongoose = require('mongoose');
const Staff = require('../models/Staff');

const addressFromInput = (input = {}) => ({
    label: String(input.label || 'Home').trim().slice(0, 40),
    recipientName: String(input.recipientName || '').trim(),
    phone: String(input.phone || '').trim(),
    addressLine: String(input.addressLine || '').trim(),
    city: String(input.city || '').trim(),
    county: String(input.county || '').trim(),
    isDefault: input.isDefault === true,
});

const addressInputIsValid = (address) =>
    address.recipientName.length > 0 && address.recipientName.length <= 120 &&
    address.phone.length > 0 && address.phone.length <= 20 &&
    address.addressLine.length > 0 && address.addressLine.length <= 200 &&
    address.city.length > 0 && address.city.length <= 80 &&
    address.county.length > 0 && address.county.length <= 80;

const getAccount = async (req, res) => {
    try {
        const account = await Staff.findById(req.user._id)
            .select('name email phone avatar createdAt')
            .lean();
        if (!account) {
            return res.status(404).json({ message: 'Your account could not be found.' });
        }
        return res.json({ data: account });
    } catch (error) {
        console.error('Error loading buyer account:', error);
        return res.status(500).json({ message: 'Unable to load your account details.' });
    }
};

const updateAccount = async (req, res) => {
    try {
        const input = req.body || {};
        const allowedFields = new Set(['name', 'phone']);
        if (Object.keys(input).some((field) => !allowedFields.has(field))) {
            return res.status(400).json({ message: 'Only your name and phone number can be updated here.' });
        }

        const name = typeof input.name === 'string' ? input.name.trim() : '';
        const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
        const phoneDigits = phone.replace(/\D/g, '');
        if (!name || name.length > 120) {
            return res.status(400).json({ message: 'Enter a name between 1 and 120 characters.' });
        }
        if (phone.length > 20 || (phone && (!/^[+()\d\s.-]+$/.test(phone) || phoneDigits.length < 7))) {
            return res.status(400).json({ message: 'Enter a valid phone number of up to 20 characters.' });
        }

        const account = await Staff.findById(req.user._id);
        if (!account) {
            return res.status(404).json({ message: 'Your account could not be found.' });
        }
        account.name = name;
        account.phone = phone;
        await account.save();

        return res.json({
            data: {
                id: account.id,
                name: account.name,
                email: account.email,
                phone: account.phone,
                avatar: account.avatar,
                createdAt: account.createdAt,
            },
        });
    } catch (error) {
        console.error('Error updating buyer account:', error);
        return res.status(500).json({ message: 'Unable to update your account details.' });
    }
};

const getTrendingProducts = async (req, res) => {
    try {
        const Product = mongoose.model('Product');
        const Order = mongoose.model('Order');
        const activitySince = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
        const [sales, wishlistRows] = await Promise.all([
            Order.aggregate([
                {
                    $match: {
                        createdAt: { $gte: activitySince },
                        paymentStatus: 'paid',
                        status: { $ne: 'cancelled' },
                        product: { $type: 'objectId' },
                        quantity: { $gt: 0 },
                    },
                },
                {
                    $group: {
                        _id: '$product',
                        paidOrderCount: { $sum: 1 },
                        purchasedUnits: { $sum: '$quantity' },
                    },
                },
            ]),
            Staff.aggregate([
                { $match: { role: 'buyer', isActive: { $ne: false } } },
                { $unwind: '$wishlistProductIds' },
                {
                    $group: {
                        _id: '$wishlistProductIds',
                        wishlistCount: { $sum: 1 },
                    },
                },
            ]),
        ]);

        const activityByProduct = new Map();
        for (const sale of sales) {
            activityByProduct.set(String(sale._id), {
                paidOrderCount: Number(sale.paidOrderCount || 0),
                purchasedUnits: Number(sale.purchasedUnits || 0),
                wishlistCount: 0,
            });
        }
        for (const wishlist of wishlistRows) {
            const key = String(wishlist._id);
            const activity = activityByProduct.get(key) || {
                paidOrderCount: 0,
                purchasedUnits: 0,
                wishlistCount: 0,
            };
            activity.wishlistCount = Number(wishlist.wishlistCount || 0);
            activityByProduct.set(key, activity);
        }

        const rankedIds = [...activityByProduct.entries()]
            .filter(([, activity]) => activity.paidOrderCount > 0 || activity.wishlistCount > 0)
            .sort(([leftId, left], [rightId, right]) => {
                const leftActivity = left.purchasedUnits + left.wishlistCount;
                const rightActivity = right.purchasedUnits + right.wishlistCount;
                return rightActivity - leftActivity ||
                    right.purchasedUnits - left.purchasedUnits ||
                    right.paidOrderCount - left.paidOrderCount ||
                    leftId.localeCompare(rightId);
            })
            .slice(0, 8)
            .map(([id]) => id);

        if (!rankedIds.length) {
            return res.json({ data: [] });
        }

        const products = await Product.find({
            _id: { $in: rankedIds },
            isActive: { $ne: false },
            publicationStatus: { $in: ['published', null] },
            visibility: { $in: ['public', null] },
        })
            .select('name description price discountPrice brand listingType category image stock variants featured ratingAverage ratingCount seller')
            .populate('seller', 'name username')
            .lean();
        const productsById = new Map(products.map((product) => [String(product._id), product]));
        return res.json({
            data: rankedIds.map((id) => productsById.get(id)).filter(Boolean),
        });
    } catch (error) {
        console.error('Error loading trending buyer products:', error);
        return res.status(500).json({ message: 'Unable to load trending products.' });
    }
};

const getWishlist = async (req, res) => {
    try {
        const account = await Staff.findById(req.user._id).select('wishlistProductIds').lean();
        const productIds = account?.wishlistProductIds || [];
        const Product = mongoose.model('Product');
        const products = await Product.find({
            _id: { $in: productIds },
            isActive: { $ne: false },
            publicationStatus: { $in: ['published', null] },
            visibility: { $in: ['public', null] },
        })
            .select('name description price listingType category image stock featured createdAt')
            .populate('seller', 'name username')
            .lean();
        const orderedProducts = productIds
            .map((id) => products.find((product) => product._id.toString() === id.toString()))
            .filter(Boolean);
        return res.json({ data: orderedProducts });
    } catch (error) {
        console.error('Error loading buyer wishlist:', error);
        return res.status(500).json({ message: 'Unable to load your wishlist.' });
    }
};

const addWishlistItem = async (req, res) => {
    try {
        const { productId } = req.body || {};
        if (!mongoose.isValidObjectId(productId)) {
            return res.status(400).json({ message: 'A valid product ID is required.' });
        }
        const Product = mongoose.model('Product');
        const product = await Product.findOne({
            _id: productId,
            isActive: { $ne: false },
            publicationStatus: { $in: ['published', null] },
            visibility: { $in: ['public', null] },
        }).select('_id');
        if (!product) {
            return res.status(404).json({ message: 'This product is no longer available.' });
        }
        const account = await Staff.findByIdAndUpdate(
            req.user._id,
            { $addToSet: { wishlistProductIds: product._id } },
            { new: true },
        ).select('wishlistProductIds');
        if (!account) {
            return res.status(404).json({ message: 'Your account could not be found.' });
        }
        return res.json({ data: account.wishlistProductIds });
    } catch (error) {
        console.error('Error saving buyer wishlist item:', error);
        return res.status(500).json({ message: 'Unable to save this product to your wishlist.' });
    }
};

const removeWishlistItem = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.productId)) {
            return res.status(400).json({ message: 'Invalid product ID.' });
        }
        const account = await Staff.findByIdAndUpdate(
            req.user._id,
            { $pull: { wishlistProductIds: req.params.productId } },
            { new: true },
        ).select('wishlistProductIds');
        return res.json({ data: account?.wishlistProductIds || [] });
    } catch (error) {
        console.error('Error removing buyer wishlist item:', error);
        return res.status(500).json({ message: 'Unable to remove this product from your wishlist.' });
    }
};

const getAddresses = async (req, res) => {
    try {
        const account = await Staff.findById(req.user._id).select('deliveryAddresses').lean();
        return res.json({ data: account?.deliveryAddresses || [] });
    } catch (error) {
        console.error('Error loading buyer delivery addresses:', error);
        return res.status(500).json({ message: 'Unable to load your delivery addresses.' });
    }
};

const createAddress = async (req, res) => {
    try {
        const account = await Staff.findById(req.user._id).select('deliveryAddresses');
        if (!account) {
            return res.status(404).json({ message: 'Your account could not be found.' });
        }
        const address = addressFromInput(req.body);
        if (!addressInputIsValid(address)) {
            return res.status(400).json({ message: 'Complete each delivery-address field within its allowed length.' });
        }
        if (account.deliveryAddresses.length >= 10) {
            return res.status(400).json({ message: 'You can save up to 10 delivery addresses.' });
        }
        if (address.isDefault || account.deliveryAddresses.length === 0) {
            account.deliveryAddresses.forEach((item) => { item.isDefault = false; });
            address.isDefault = true;
        }
        account.deliveryAddresses.push(address);
        await account.save();
        return res.status(201).json({ data: account.deliveryAddresses });
    } catch (error) {
        console.error('Error saving buyer delivery address:', error);
        return res.status(500).json({ message: 'Unable to save this delivery address.' });
    }
};

const updateAddress = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.addressId)) {
            return res.status(400).json({ message: 'Invalid address ID.' });
        }
        const account = await Staff.findById(req.user._id).select('deliveryAddresses');
        if (!account) {
            return res.status(404).json({ message: 'Your account could not be found.' });
        }
        const currentAddress = account.deliveryAddresses.id(req.params.addressId);
        if (!currentAddress) {
            return res.status(404).json({ message: 'Delivery address not found.' });
        }
        const address = addressFromInput({ ...currentAddress.toObject(), ...req.body });
        if (!addressInputIsValid(address)) {
            return res.status(400).json({ message: 'Complete each delivery-address field within its allowed length.' });
        }
        if (address.isDefault) {
            account.deliveryAddresses.forEach((item) => { item.isDefault = false; });
        }
        currentAddress.set(address);
        await account.save();
        return res.json({ data: account.deliveryAddresses });
    } catch (error) {
        console.error('Error updating buyer delivery address:', error);
        return res.status(500).json({ message: 'Unable to update your delivery address.' });
    }
};

const removeAddress = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.addressId)) {
            return res.status(400).json({ message: 'Invalid address ID.' });
        }
        const account = await Staff.findById(req.user._id).select('deliveryAddresses');
        if (!account) {
            return res.status(404).json({ message: 'Your account could not be found.' });
        }
        const address = account.deliveryAddresses.id(req.params.addressId);
        if (!address) {
            return res.status(404).json({ message: 'Delivery address not found.' });
        }
        const wasDefault = address.isDefault;
        address.deleteOne();
        if (wasDefault && account.deliveryAddresses.length) {
            account.deliveryAddresses[0].isDefault = true;
        }
        await account.save();
        return res.json({ data: account.deliveryAddresses });
    } catch (error) {
        console.error('Error removing buyer delivery address:', error);
        return res.status(500).json({ message: 'Unable to remove this delivery address.' });
    }
};

module.exports = {
    getAccount,
    updateAccount,
    getTrendingProducts,
    getWishlist,
    addWishlistItem,
    removeWishlistItem,
    getAddresses,
    createAddress,
    updateAddress,
    removeAddress,
};
