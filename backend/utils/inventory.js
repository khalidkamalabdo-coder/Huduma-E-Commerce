const MAX_VARIANTS = 100;
const MAX_STOCK = 1_000_000;

const isValidIdempotencyKey = (value) =>
    typeof value === 'string' && /^[A-Za-z0-9._:-]{16,100}$/.test(value);

const resolveCheckoutRequestId = (value, fallbackId) => {
    const key = typeof value === 'string' ? value.trim() : '';
    if (!key) return fallbackId;
    return isValidIdempotencyKey(key) ? key : null;
};

const normalizeVariants = (value) => {
    if (!Array.isArray(value) || value.length > MAX_VARIANTS) return null;

    const variants = [];
    const skus = new Set();
    const names = new Set();
    let totalStock = 0;

    for (const item of value) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
        const name = String(item.name || '').trim();
        const size = String(item.size || '').trim();
        const color = String(item.color || '').trim();
        const sku = String(item.sku || '').trim().toUpperCase();
        const stock = Number(item.stock);
        const key = name.toLowerCase();
        const skuKey = sku.toLowerCase();

        if (!name || name.length > 120 || size.length > 80 || color.length > 80 ||
            !sku || sku.length > 80 || !Number.isSafeInteger(stock) ||
            stock < 0 || stock > MAX_STOCK || names.has(key) || skus.has(skuKey)) {
            return null;
        }

        names.add(key);
        skus.add(skuKey);
        totalStock += stock;
        if (totalStock > MAX_STOCK) return null;
        variants.push({
            ...(item._id ? { _id: String(item._id) } : {}),
            name,
            size,
            color,
            sku,
            stock,
        });
    }

    return variants;
};

const totalVariantStock = (variants) =>
    variants.reduce((total, variant) => total + variant.stock, 0);

module.exports = {
    MAX_STOCK,
    isValidIdempotencyKey,
    normalizeVariants,
    resolveCheckoutRequestId,
    totalVariantStock,
};
