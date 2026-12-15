const mongoose = require('mongoose');
const { MAX_STOCK } = require('./inventory');

const MAX_BULK_PRODUCTS = 50;
const MAX_PRODUCT_PRICE = 1_000_000_000;

const validationError = (message) => Object.assign(new Error(message), { status: 400 });

const parseNumberInput = (value) => (
    (typeof value === 'number' || typeof value === 'string') && String(value).trim() !== ''
        ? Number(value)
        : Number.NaN
);

const normalizeProductIds = (value) => {
    if (!Array.isArray(value) || value.length < 1 || value.length > MAX_BULK_PRODUCTS) {
        throw validationError(`Select between 1 and ${MAX_BULK_PRODUCTS} products.`);
    }

    const ids = value.map((id) => String(id || '').trim().toLowerCase());
    if (ids.some((id) => !mongoose.isValidObjectId(id)) || new Set(ids).size !== ids.length) {
        throw validationError('Product selection contains an invalid or duplicate ID.');
    }
    return ids;
};

const calculateBulkPrice = (product, mode, amount) => {
    const value = parseNumberInput(amount);
    if (!Number.isFinite(value) ||
        (mode === 'set' && (value <= 0 || value > MAX_PRODUCT_PRICE)) ||
        (mode === 'percent' && (value <= -100 || value > 1000)) ||
        !['set', 'percent'].includes(mode)) {
        throw validationError('Enter a valid fixed price or percentage change.');
    }

    const nextPrice = mode === 'set'
        ? Math.round(value * 100) / 100
        : Math.round(Number(product.price) * (1 + value / 100) * 100) / 100;
    if (!Number.isFinite(nextPrice) || nextPrice <= 0 || nextPrice > MAX_PRODUCT_PRICE) {
        throw validationError(`The resulting price for "${product.name}" is invalid.`);
    }
    if (Number(product.discountPrice) > 0 && Number(product.discountPrice) >= nextPrice) {
        throw validationError(`Update or remove the discount for "${product.name}" before lowering its price.`);
    }
    return nextPrice;
};

const normalizeBulkStockTargets = (products, updates) => {
    if (!Array.isArray(updates) || updates.length !== products.length) {
        throw validationError('Provide a stock value for every selected product.');
    }

    const productMap = new Map(products.map((product) => [String(product._id).toLowerCase(), product]));
    const updateMap = new Map();
    for (const update of updates) {
        const productId = String(update?.productId || '').trim().toLowerCase();
        if (!mongoose.isValidObjectId(productId) || !productMap.has(productId) || updateMap.has(productId)) {
            throw validationError('Stock updates must contain each selected product exactly once.');
        }
        updateMap.set(productId, update);
    }

    return products.map((product) => {
        const productId = String(product._id).toLowerCase();
        const update = updateMap.get(productId);
        if (product.variants.length) {
            if (!Array.isArray(update.variants) || update.variants.length !== product.variants.length) {
                throw validationError(`Provide a stock value for every variant of "${product.name}".`);
            }
            const variantsById = new Map(product.variants.map((variant) => [
                String(variant._id).toLowerCase(),
                variant,
            ]));
            const seenVariantIds = new Set();
            const variants = update.variants.map((target) => {
                const variantId = String(target?.variantId || '').trim().toLowerCase();
                const stock = parseNumberInput(target?.stock);
                if (!mongoose.isValidObjectId(variantId) ||
                    !variantsById.has(variantId) ||
                    seenVariantIds.has(variantId) ||
                    !Number.isSafeInteger(stock) ||
                    stock < 0 ||
                    stock > MAX_STOCK) {
                    throw validationError(`A stock value for "${product.name}" is invalid.`);
                }
                seenVariantIds.add(variantId);
                return { variantId, stock };
            });
            if (variants.reduce((total, variant) => total + variant.stock, 0) > MAX_STOCK) {
                throw validationError(`Total variant stock for "${product.name}" exceeds the allowed limit.`);
            }
            return { productId, variants };
        }

        const stock = parseNumberInput(update.stock);
        if (update.variants !== undefined ||
            !Number.isSafeInteger(stock) ||
            stock < 0 ||
            stock > MAX_STOCK) {
            throw validationError(`A stock value for "${product.name}" is invalid.`);
        }
        return { productId, stock };
    });
};

module.exports = {
    MAX_BULK_PRODUCTS,
    calculateBulkPrice,
    normalizeBulkStockTargets,
    normalizeProductIds,
};
