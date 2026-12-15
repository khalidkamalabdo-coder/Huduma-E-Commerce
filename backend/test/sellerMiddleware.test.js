const assert = require('node:assert/strict');
const test = require('node:test');
const SellerApplication = require('../models/SellerApplication');
const requireApprovedSeller = require('../middleware/sellerMiddleware');

const originalFindOne = SellerApplication.findOne;

function makeResponse() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };
}

test.afterEach(() => {
    SellerApplication.findOne = originalFindOne;
});

test('allows an authenticated seller with an approved application', async () => {
    SellerApplication.findOne = (query) => {
        assert.deepEqual(query, { applicant: 'seller-1', status: 'approved' });
        return { select: () => ({ lean: async () => ({ _id: 'application-1' }) }) };
    };

    let continued = false;
    await requireApprovedSeller(
        { user: { _id: 'seller-1', role: 'seller' } },
        makeResponse(),
        () => { continued = true; },
    );

    assert.equal(continued, true);
});

test('denies a seller whose application is not approved', async () => {
    SellerApplication.findOne = () => ({
        select: () => ({ lean: async () => null }),
    });

    const response = makeResponse();
    await requireApprovedSeller(
        { user: { _id: 'seller-1', role: 'seller' } },
        response,
        () => assert.fail('unapproved seller must not continue'),
    );

    assert.equal(response.statusCode, 403);
    assert.match(response.body.message, /must be approved/);
});

test('does not query seller applications for non-seller accounts', async () => {
    SellerApplication.findOne = () => assert.fail('buyer request must not query applications');

    const response = makeResponse();
    await requireApprovedSeller(
        { user: { _id: 'buyer-1', role: 'buyer' } },
        response,
        () => assert.fail('buyer must not continue'),
    );

    assert.equal(response.statusCode, 403);
    assert.match(response.body.message, /Approved seller access is required/);
});
