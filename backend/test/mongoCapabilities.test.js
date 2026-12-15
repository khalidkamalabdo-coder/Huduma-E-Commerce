const test = require('node:test');
const assert = require('node:assert/strict');
const { transactionCapabilityFromHello } = require('../utils/mongoCapabilities');

test('reports transaction support from MongoDB deployment type and wire version', () => {
    assert.equal(
        transactionCapabilityFromHello({ setName: 'rs0', maxWireVersion: 7 }).supportsTransactions,
        true,
    );
    assert.equal(
        transactionCapabilityFromHello({ msg: 'isdbgrid', maxWireVersion: 8 }).supportsTransactions,
        true,
    );
    assert.equal(
        transactionCapabilityFromHello({ setName: 'rs0', maxWireVersion: 6 }).supportsTransactions,
        false,
    );
    assert.equal(
        transactionCapabilityFromHello({ maxWireVersion: 21 }).supportsTransactions,
        false,
    );
});
