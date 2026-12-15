const test = require('node:test');
const assert = require('node:assert/strict');
const {
    MAX_STOCK,
    isValidIdempotencyKey,
    normalizeVariants,
    resolveCheckoutRequestId,
    totalVariantStock,
} = require('../utils/inventory');
const {
    calculateBulkPrice,
    normalizeBulkStockTargets,
    normalizeProductIds,
} = require('../utils/bulkProducts');

test('normalizes valid variants and calculates their aggregate availability', () => {
    const variants = normalizeVariants([
        { name: 'Small / Blue', size: 'Small', color: 'Blue', sku: 'sb-1', stock: '3' },
        { name: 'Large / Blue', size: 'Large', color: 'Blue', sku: 'lb-1', stock: 5 },
    ]);

    assert.equal(variants.length, 2);
    assert.equal(variants[0].sku, 'SB-1');
    assert.equal(totalVariantStock(variants), 8);
});

test('rejects duplicate SKUs, duplicate names, invalid stock and oversized variant sets', () => {
    assert.equal(normalizeVariants([
        { name: 'Small', sku: 'same', stock: 1 },
        { name: 'Large', sku: 'SAME', stock: 2 },
    ]), null);
    assert.equal(normalizeVariants([
        { name: 'Small', sku: 'one', stock: 1 },
        { name: ' small ', sku: 'two', stock: 1 },
    ]), null);
    assert.equal(normalizeVariants([{ name: 'Small', sku: 'one', stock: -1 }]), null);
    assert.equal(normalizeVariants([{ name: 'Small', sku: 'one', stock: MAX_STOCK + 1 }]), null);
    assert.equal(normalizeVariants([
        { name: 'One', sku: 'one', stock: MAX_STOCK },
        { name: 'Two', sku: 'two', stock: 1 },
    ]), null);
    assert.equal(normalizeVariants(Array(101).fill({ name: 'Size', sku: 'sku', stock: 0 })), null);
});

test('validates bounded idempotency keys and preserves legacy requests without one', () => {
    assert.equal(isValidIdempotencyKey('550e8400-e29b-41d4-a716-446655440000'), true);
    assert.equal(isValidIdempotencyKey('too-short'), false);
    assert.equal(isValidIdempotencyKey('contains spaces 123'), false);
    assert.equal(isValidIdempotencyKey('a'.repeat(101)), false);
    assert.equal(resolveCheckoutRequestId('', 'generated-request-id-1234'), 'generated-request-id-1234');
    assert.equal(
        resolveCheckoutRequestId('550e8400-e29b-41d4-a716-446655440000', 'unused-fallback'),
        '550e8400-e29b-41d4-a716-446655440000',
    );
    assert.equal(resolveCheckoutRequestId('too-short', 'unused-fallback'), null);
});

test('validates bulk selections and calculates safe fixed and percentage prices', () => {
    assert.deepEqual(normalizeProductIds([
        '507f1f77bcf86cd799439011',
        '507f1f77bcf86cd799439012',
    ]), ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012']);
    assert.throws(() => normalizeProductIds([
        '507f1f77bcf86cd799439011',
        '507f1f77bcf86cd799439011',
    ]), /duplicate ID/);
    assert.equal(calculateBulkPrice({ name: 'Lamp', price: 100 }, 'percent', 12.5), 112.5);
    assert.equal(calculateBulkPrice({ name: 'Lamp', price: 100 }, 'set', 75.555), 75.56);
    assert.throws(() => calculateBulkPrice({
        name: 'Lamp',
        price: 100,
        discountPrice: 70,
    }, 'set', 60), /discount/);
});

test('requires complete, bounded stock targets for legacy and variant listings', () => {
    const products = [
        { _id: '507f1f77bcf86cd799439011', name: 'Legacy product', variants: [] },
        {
            _id: '507f1f77bcf86cd799439012',
            name: 'Variant product',
            variants: [
                { _id: '507f1f77bcf86cd799439013' },
                { _id: '507f1f77bcf86cd799439014' },
            ],
        },
    ];
    const targets = normalizeBulkStockTargets(products, [
        { productId: products[0]._id, stock: 12 },
        {
            productId: products[1]._id,
            variants: [
                { variantId: products[1].variants[0]._id, stock: 4 },
                { variantId: products[1].variants[1]._id, stock: 8 },
            ],
        },
    ]);

    assert.equal(targets[0].stock, 12);
    assert.equal(targets[1].variants.reduce((total, variant) => total + variant.stock, 0), 12);
    assert.throws(() => normalizeBulkStockTargets(products, [
        { productId: products[0]._id, stock: MAX_STOCK + 1 },
        { productId: products[1]._id, variants: [] },
    ]), /invalid|every variant/i);
});
