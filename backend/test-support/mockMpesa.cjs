const fs = require('node:fs');
const axios = require('axios');

const capturePath = process.env.PROMOTION_TEST_MPESA_CAPTURE;
if (!capturePath) {
  throw new Error('PROMOTION_TEST_MPESA_CAPTURE is required for the M-Pesa test adapter.');
}

const record = (event) => {
  fs.appendFileSync(capturePath, `${JSON.stringify(event)}\n`, 'utf8');
};

axios.get = async (url) => {
  if (String(url).startsWith('https://sandbox.safaricom.co.ke/oauth/v1/generate')) {
    record({ type: 'oauth', mocked: true });
    return { data: { access_token: 'phase-d-test-token' } };
  }
  throw new Error(`Blocked unexpected outbound GET in test: ${url}`);
};

axios.post = async (url, body) => {
  if (String(url).startsWith('https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest')) {
    record({
      type: 'stkpush',
      mocked: true,
      amount: body.Amount,
      phone: body.PhoneNumber,
    });
    return {
      data: {
        CheckoutRequestID: `PHASED_${body.PhoneNumber}`,
        MerchantRequestID: `MERCHANT_${body.PhoneNumber}`,
        CustomerMessage: 'Mock payment prompt sent.',
      },
    };
  }

  if (String(url).startsWith('https://sandbox.safaricom.co.ke/mpesa/stkpushquery/v1/query')) {
    const checkoutRequestId = String(body.CheckoutRequestID || '');
    const resultCode = checkoutRequestId.endsWith('000001') ? '1032' : '0';
    record({
      type: 'verification',
      mocked: true,
      checkoutRequestId,
      resultCode,
    });
    return { data: { ResultCode: resultCode, ResultDesc: 'Mock verification result.' } };
  }

  throw new Error(`Blocked unexpected outbound POST in test: ${url}`);
};
