const fs = require('node:fs');
const crypto = require('node:crypto');
const { OAuth2 } = require('oauth');

const configPath = process.env.GOOGLE_TEST_MOCK_CONFIG;
const capturePath = process.env.GOOGLE_TEST_MOCK_CAPTURE;
const usedAuthorizationCodes = new Set();

if (!configPath || !capturePath) {
  throw new Error('Google OAuth test adapter configuration is incomplete.');
}

const readJson = (filePath, fallback = {}) => {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
};

const record = (event) => {
  fs.appendFileSync(capturePath, `${JSON.stringify(event)}\n`, 'utf8');
};

OAuth2.prototype.getOAuthAccessToken = function mockGoogleTokenExchange(code, _params, callback) {
  if (!String(this._accessTokenUrl).includes('googleapis.com')) {
    return callback(new Error('Blocked unexpected OAuth token request in test.'));
  }

  const config = readJson(configPath);
  const codeHash = crypto.createHash('sha256').update(String(code)).digest('hex');
  record({ type: 'token', codeHash });
  if (usedAuthorizationCodes.has(codeHash) || config.tokenMode === 'fail') {
    usedAuthorizationCodes.add(codeHash);
    return callback({ statusCode: 400, data: '{"error":"invalid_grant"}' });
  }
  if (config.tokenMode === 'unavailable') {
    return callback(new Error('Mock Google token endpoint unavailable.'));
  }
  usedAuthorizationCodes.add(codeHash);
  if (config.tokenMode === 'missing-token') {
    return callback(null, undefined, undefined, {});
  }
  return callback(null, 'test-only-google-access-token', undefined, {});
};

OAuth2.prototype.get = function mockGoogleProfile(url, accessToken, callback) {
  if (!String(url).startsWith('https://www.googleapis.com/oauth2/v3/userinfo')) {
    return callback(new Error('Blocked unexpected OAuth profile request in test.'));
  }

  const config = readJson(configPath);
  record({ type: 'profile', tokenProvided: Boolean(accessToken) });
  if (config.profileMode === 'fail') {
    return callback(new Error('Mock Google profile service unavailable.'));
  }
  if (config.profileMode === 'malformed') {
    return callback(null, '{"sub":', { statusCode: 200 });
  }
  return callback(null, JSON.stringify(config.profile || {}), { statusCode: 200 });
};
