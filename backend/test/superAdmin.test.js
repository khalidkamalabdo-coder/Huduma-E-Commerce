const assert = require('node:assert/strict');
const { test } = require('node:test');
const { configuredAdminEmail, isSuperAdmin } = require('../utils/superAdmin');

test('configured admin access requires the configured Gmail and Google authentication', (t) => {
    const previousAdminEmail = process.env.ADMIN_EMAIL;
    const previousLegacyEmail = process.env.SUPER_ADMIN_EMAIL;
    t.after(() => {
        if (previousAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
        else process.env.ADMIN_EMAIL = previousAdminEmail;
        if (previousLegacyEmail === undefined) delete process.env.SUPER_ADMIN_EMAIL;
        else process.env.SUPER_ADMIN_EMAIL = previousLegacyEmail;
    });

    process.env.ADMIN_EMAIL = 'Owner@gmail.com';
    process.env.SUPER_ADMIN_EMAIL = 'legacy@example.com';

    const owner = {
        email: 'owner@gmail.com',
        role: 'admin',
        googleId: 'google-subject',
    };

    assert.equal(configuredAdminEmail(), 'owner@gmail.com');
    assert.equal(isSuperAdmin(owner, 'Google'), true);
    assert.equal(isSuperAdmin(owner, 'Facebook'), false);
    assert.equal(isSuperAdmin({ ...owner, googleId: '' }, 'Google'), false);
    assert.equal(isSuperAdmin({ ...owner, role: 'seller' }, 'Google'), false);
    assert.equal(isSuperAdmin({ ...owner, email: 'other@gmail.com' }, 'Google'), false);

    process.env.ADMIN_EMAIL = 'owner@example.com';
    assert.equal(configuredAdminEmail(), '');
    assert.equal(isSuperAdmin(owner, 'Google'), false);
});
