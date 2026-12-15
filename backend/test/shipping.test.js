const test = require('node:test');
const assert = require('node:assert/strict');
const {
    canTransitionShippingStatus,
    normalizeShippingMethod,
} = require('../utils/shipping');

test('normalizes valid shipping methods and rejects inconsistent delivery ranges', () => {
    assert.deepEqual(normalizeShippingMethod({
        name: '  Same Day  ',
        description: 'Local delivery',
        fee: '125.25',
        minDeliveryDays: '0',
        maxDeliveryDays: '0',
    }), {
        name: 'Same Day',
        description: 'Local delivery',
        fee: 125.25,
        minDeliveryDays: 0,
        maxDeliveryDays: 0,
        isActive: true,
    });
    assert.equal(normalizeShippingMethod({
        name: 'Invalid range',
        fee: 10,
        minDeliveryDays: 3,
        maxDeliveryDays: 2,
    }), null);
});

test('allows only forward shipment transitions', () => {
    assert.equal(canTransitionShippingStatus('pending', 'dispatched'), true);
    assert.equal(canTransitionShippingStatus('in_transit', 'delivered'), true);
    assert.equal(canTransitionShippingStatus('delivered', 'in_transit'), false);
    assert.equal(canTransitionShippingStatus('cancelled', 'dispatched'), false);
});
