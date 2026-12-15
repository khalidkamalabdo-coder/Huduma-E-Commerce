const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  service: process.env.EMAIL_SERVICE || 'gmail',
  auth: {
    user: process.env.EMAIL_USER || 'hudumashop10@gmail.com', 
    pass: process.env.EMAIL_APP_PASS,
  },
  tls: {
    rejectUnauthorized: false
  }
});

const sendOTPEmail = async (email, otp) => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_APP_PASS) {
    const error = new Error('Authentication email is not configured. Set EMAIL_USER and EMAIL_APP_PASS in the backend environment.');
    error.code = 'OTP_EMAIL_NOT_CONFIGURED';
    throw error;
  }

  try {
    const mailOptions = {
      from: `Huduma Shop Support <${process.env.EMAIL_USER || 'hudumashop10@gmail.com'}>`,
      to: email,
      subject: 'Your 2FA Login Code',
      text: `Your verification code is: ${otp}. It will expire in 10 minutes.`
    };
    
    await transporter.sendMail(mailOptions);
  } catch (error) {
    console.error('Error sending OTP email:', error);
    const deliveryError = new Error('Could not send authentication email. Check the backend email settings and try again.', { cause: error });
    deliveryError.code = 'OTP_EMAIL_DELIVERY_FAILED';
    throw deliveryError;
  }
};

const sendPasswordResetEmail = async (email, resetUrl) => {
  try {
    await transporter.sendMail({
      from: `Huduma Shop Support <${process.env.EMAIL_USER || 'hudumashop10@gmail.com'}>`,
      to: email,
      subject: 'Reset your password',
      text: `Use this link to reset your password. It expires in one hour: ${resetUrl}`,
      html: `<p>Use the link below to reset your password. It expires in one hour.</p><p><a href="${resetUrl}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`
    });
  } catch (error) {
    console.error('Error sending password reset email:', error);
    throw new Error('Could not send password reset email', { cause: error });
  }
};

module.exports = sendOTPEmail;
module.exports.sendOTPEmail = sendOTPEmail;
module.exports.sendPasswordResetEmail = sendPasswordResetEmail;