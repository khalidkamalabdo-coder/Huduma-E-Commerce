const assert = require('node:assert/strict');
const { test } = require('node:test');
const axios = require('axios');
const emailDelivery = require('../utils/sendEmail');

const originalPost = axios.post;
const originalConsoleError = console.error;
const originalApiKey = process.env.BREVO_API_KEY;
const originalSenderEmail = process.env.BREVO_SENDER_EMAIL;

test('verification and password reset messages are sent through Brevo', async (t) => {
    t.after(() => {
        axios.post = originalPost;
        console.error = originalConsoleError;
        if (originalApiKey === undefined) delete process.env.BREVO_API_KEY;
        else process.env.BREVO_API_KEY = originalApiKey;
        if (originalSenderEmail === undefined) delete process.env.BREVO_SENDER_EMAIL;
        else process.env.BREVO_SENDER_EMAIL = originalSenderEmail;
    });

    process.env.BREVO_API_KEY = 'test-brevo-key';
    process.env.BREVO_SENDER_EMAIL = 'verified@example.test';
    const requests = [];
    axios.post = async (...request) => {
        requests.push(request);
        return { status: 201 };
    };

    await emailDelivery.sendOTPEmail('buyer@example.test', '123456');
    await emailDelivery.sendPasswordResetOTP('buyer@example.test', '654321');

    assert.equal(requests.length, 2);
    assert.equal(requests[0][0], 'https://api.brevo.com/v3/smtp/email');
    assert.equal(requests[0][2].headers['api-key'], 'test-brevo-key');
    assert.deepEqual(requests[0][1].to, [{ email: 'buyer@example.test' }]);
    assert.match(requests[0][1].textContent, /123456/);
    assert.match(requests[1][1].subject, /password reset/i);
    assert.match(requests[1][1].textContent, /654321/);

    axios.post = async () => {
        throw Object.assign(new Error('provider failure'), {
            code: 'ERR_BAD_REQUEST',
            response: { status: 401 },
        });
    };
    console.error = () => {};
    await assert.rejects(
        emailDelivery.sendOTPEmail('buyer@example.test', '000000'),
        (error) => error.code === 'OTP_EMAIL_DELIVERY_FAILED' && !error.cause
    );

    delete process.env.BREVO_API_KEY;
    await assert.rejects(
        emailDelivery.sendOTPEmail('buyer@example.test', '000000'),
        (error) => error.code === 'OTP_EMAIL_NOT_CONFIGURED'
    );
});
