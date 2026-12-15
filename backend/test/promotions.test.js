const test = require('node:test');
const assert = require('node:assert/strict');
const {
    allocateDiscountMinorUnits,
    calculateDiscountMinorUnits,
    isSupportedMpesaTotal,
    normalizePromotion,
    paymentTotalMinorUnits,
    toMinorUnits,
} = require('../utils/promotions');

const future = new Date(Date.now() + 24 * 60 * 60 * 1000);

test('normalizes coupon codes, limits, and dates while rejecting invalid configurations', () => {
    const promotion = normalizePromotion({
        code: '  winter-25 ',
        name: 'Winter sale',
        discountType: 'percentage',
        discountValue: '12.5',
        minOrderAmount: '100.25',
        maxDiscountAmount: '500',
        expiresAt: future.toISOString(),
        usageLimit: '100',
        perCustomerLimit: '2',
    });

    assert.equal(promotion.code, 'WINTER-25');
    assert.equal(promotion.discountValue, 12.5);
    assert.equal(promotion.minOrderAmount, 100.25);
    assert.equal(promotion.maxDiscountAmount, 500);
    assert.equal(promotion.perCustomerLimit, 2);
    const unlimitedPromotion = normalizePromotion({
        usageLimit: null,
        perCustomerLimit: null,
    }, promotion);
    assert.equal(unlimitedPromotion.usageLimit, null);
    assert.equal(unlimitedPromotion.perCustomerLimit, null);
    assert.equal(normalizePromotion({
        code: 'BAD CODE',
        name: 'Invalid',
        discountType: 'fixed',
        discountValue: 20,
        expiresAt: future.toISOString(),
    }), null);
    assert.equal(normalizePromotion({
        code: 'EXPIRED',
        name: 'Expired',
        discountType: 'fixed',
        discountValue: 20,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
    }), null);
});

test('calculates fixed and percentage discounts with minimum and maximum bounds', () => {
    const percent = normalizePromotion({
        code: 'PERCENT10',
        name: 'Ten percent',
        discountType: 'percentage',
        discountValue: 10,
        minOrderAmount: 50,
        maxDiscountAmount: 300,
        expiresAt: future,
    });
    const fixed = normalizePromotion({
        code: 'FIXED100',
        name: 'KES 100 off',
        discountType: 'fixed',
        discountValue: 100,
        expiresAt: future,
    });

    assert.equal(calculateDiscountMinorUnits(percent, 10_000_00), 30_000);
    assert.equal(calculateDiscountMinorUnits(percent, 100_000), 10_000);
    assert.equal(calculateDiscountMinorUnits(percent, 4_999), null);
    assert.equal(calculateDiscountMinorUnits(fixed, 15_000), 10_000);
});

test('allocates whole-KES discounts across cart order lines without creating unsupported totals', () => {
    const allocation = allocateDiscountMinorUnits([
        { subtotalMinorUnits: 10_000 },
        { subtotalMinorUnits: 20_000 },
        { subtotalMinorUnits: 30_000 },
    ], 6_000);

    assert.deepEqual(allocation, [1_000, 2_000, 3_000]);
    assert.equal(allocation.reduce((sum, amount) => sum + amount, 0), 6_000);
    assert.deepEqual(allocateDiscountMinorUnits([
        { subtotalMinorUnits: 150 },
        { subtotalMinorUnits: 150 },
    ], 100), [100, 0]);

    const total = paymentTotalMinorUnits({
        unitPrice: 125,
        quantity: 2,
        shippingFee: 50,
        discountAmount: 25,
    });
    assert.equal(total, 27_500);
    assert.equal(isSupportedMpesaTotal(total), true);
    assert.equal(isSupportedMpesaTotal(paymentTotalMinorUnits({
        unitPrice: 125.5,
        quantity: 1,
        shippingFee: 0,
    })), false);
    assert.equal(toMinorUnits(100.005), null);
});
