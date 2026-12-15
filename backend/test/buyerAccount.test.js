const test = require('node:test');
const assert = require('node:assert/strict');
const Staff = require('../models/Staff');
const SellerApplication = require('../models/SellerApplication');
const buyerController = require('../controllers/buyerController');
const requireBuyer = require('../middleware/buyerMiddleware');

const makeResponse = () => ({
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
});

test('buyer account reads query only profile-safe fields for the authenticated account', async (t) => {
    const originalFindById = Staff.findById;
    t.after(() => { Staff.findById = originalFindById; });

    const accountId = 'buyer-account-id';
    Staff.findById = (id) => {
        assert.equal(id, accountId);
        return {
            select(fields) {
                assert.equal(fields, 'name email phone avatar createdAt');
                return {
                    lean: async () => ({
                        _id: accountId,
                        name: 'Buyer Name',
                        email: 'buyer@example.test',
                        phone: '+254 700 000000',
                        avatar: '',
                        createdAt: new Date('2025-01-15T12:00:00.000Z'),
                    }),
                };
            },
        };
    };

    const response = makeResponse();
    await buyerController.getAccount({ user: { _id: accountId } }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.data.email, 'buyer@example.test');
    assert.equal(Object.hasOwn(response.body.data, 'password'), false);
});

test('buyer account updates only validated name and phone on the authenticated account', async (t) => {
    const originalFindById = Staff.findById;
    t.after(() => { Staff.findById = originalFindById; });

    const account = {
        id: 'buyer-account-id',
        name: 'Old Name',
        email: 'buyer@example.test',
        phone: '',
        avatar: '',
        createdAt: new Date('2025-01-15T12:00:00.000Z'),
        async save() {},
    };
    Staff.findById = async (id) => {
        assert.equal(id, 'buyer-account-id');
        return account;
    };

    const response = makeResponse();
    await buyerController.updateAccount({
        user: { _id: 'buyer-account-id' },
        body: { name: '  Updated Name  ', phone: '+254 700 123456' },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(account.name, 'Updated Name');
    assert.equal(account.phone, '+254 700 123456');
    assert.equal(response.body.data.email, 'buyer@example.test');
});

test('buyer account rejects attempts to change email or submit invalid phone values', async (t) => {
    const originalFindById = Staff.findById;
    t.after(() => { Staff.findById = originalFindById; });
    Staff.findById = () => {
        throw new Error('Invalid account input must be rejected before database access.');
    };

    const unauthorizedFieldResponse = makeResponse();
    await buyerController.updateAccount({
        user: { _id: 'buyer-account-id' },
        body: { name: 'Updated Name', email: 'other@example.test' },
    }, unauthorizedFieldResponse);
    assert.equal(unauthorizedFieldResponse.statusCode, 400);

    const invalidPhoneResponse = makeResponse();
    await buyerController.updateAccount({
        user: { _id: 'buyer-account-id' },
        body: { name: 'Updated Name', phone: 'not-a-phone' },
    }, invalidPhoneResponse);
    assert.equal(invalidPhoneResponse.statusCode, 400);
});

test('buyer middleware allows approved sellers while rejecting unapproved sellers and admins', async (t) => {
    const originalFindOne = SellerApplication.findOne;
    t.after(() => { SellerApplication.findOne = originalFindOne; });

    let passed = false;
    let deniedStatus = null;
    SellerApplication.findOne = (query) => {
        assert.deepEqual(query, { applicant: 'seller-account-id', status: 'approved' });
        return { select: () => ({ lean: async () => ({ _id: 'approved-application-id' }) }) };
    };
    await requireBuyer({ user: { _id: 'seller-account-id', role: 'seller' } }, makeResponse(), () => { passed = true; });
    assert.equal(passed, true);

    SellerApplication.findOne = () => ({ select: () => ({ lean: async () => null }) });
    await requireBuyer({ user: { _id: 'seller-account-id', role: 'seller' } }, {
        status(code) {
            deniedStatus = code;
            return this;
        },
        json() {},
    }, () => assert.fail('unapproved sellers must not use buyer-only operations'));
    assert.equal(deniedStatus, 403);

    deniedStatus = null;
    await requireBuyer({ user: { role: 'admin' } }, {
        status(code) {
            deniedStatus = code;
            return this;
        },
        json() {},
    }, () => assert.fail('admins must not use buyer-only operations'));
    assert.equal(deniedStatus, 403);
});
