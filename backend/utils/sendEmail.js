const axios = require('axios');

const BREVO_EMAIL_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const EMAIL_TIMEOUT_MS = 10_000;

const sendBrevoEmail = async ({ email, subject, textContent, htmlContent }) => {
    const apiKey = process.env.BREVO_API_KEY?.trim();
    const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
    if (!apiKey || !senderEmail) {
        const error = new Error(
            'Email delivery is not configured. Set BREVO_API_KEY and BREVO_SENDER_EMAIL in the backend environment.'
        );
        error.code = 'OTP_EMAIL_NOT_CONFIGURED';
        throw error;
    }

    try {
        await axios.post(
            BREVO_EMAIL_ENDPOINT,
            {
                sender: { email: senderEmail, name: 'Huduma Shop Support' },
                to: [{ email }],
                subject,
                textContent,
                htmlContent,
            },
            {
                headers: {
                    accept: 'application/json',
                    'api-key': apiKey,
                    'content-type': 'application/json',
                },
                timeout: EMAIL_TIMEOUT_MS,
            }
        );
    } catch (cause) {
        console.error('[Email] Brevo delivery failed.', {
            status: cause.response?.status,
            code: cause.code,
        });
        const error = new Error(
            'Could not deliver the email. Check the Brevo settings and try again.'
        );
        error.code = 'OTP_EMAIL_DELIVERY_FAILED';
        throw error;
    }
};

const sendOTPEmail = (email, otp) => sendBrevoEmail({
    email,
    subject: 'Your Huduma Shop verification code',
    textContent: `Your verification code is ${otp}. It expires in 10 minutes.`,
    htmlContent: `<p>Your Huduma Shop verification code is:</p><p><strong>${otp}</strong></p><p>It expires in 10 minutes. If you did not request this code, you can ignore this email.</p>`,
});

const sendPasswordResetOTP = (email, otp) => sendBrevoEmail({
    email,
    subject: 'Your Huduma Shop password reset code',
    textContent: `Your password reset code is ${otp}. It expires in 10 minutes.`,
    htmlContent: `<p>Your Huduma Shop password reset code is:</p><p><strong>${otp}</strong></p><p>It expires in 10 minutes. If you did not request this reset, you can ignore this email.</p>`,
});

module.exports = sendOTPEmail;
module.exports.sendOTPEmail = sendOTPEmail;
module.exports.sendPasswordResetOTP = sendPasswordResetOTP;
