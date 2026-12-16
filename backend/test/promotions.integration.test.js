const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { MongoClient } = require('mongodb');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const AdminAuditLog = require('../models/AdminAuditLog');
const Staff = require('../models/Staff');
const Promotion = require('../models/Promotion');
const PromotionRedemption = require('../models/PromotionRedemption');
const Payment = require('../models/Payment');
const OAuthLoginGrant = require('../models/OAuthLoginGrant');
const SellerApplication = require('../models/SellerApplication');

const backendDirectory = path.resolve(__dirname, '..');
const mongodPath = process.env.PROMOTION_TEST_MONGOD_PATH;
const jwtSecret = 'phase-d-integration-test-only-secret';
const replicaSetName = `phaseD_${process.pid}`;
const ownerEmail = 'phase-d-owner@gmail.com';

const availablePort = async () => {
  const net = require('node:net');
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
};

const waitUntil = async (description, action, child, timeoutMs = 90_000) => {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    if (child?.exitCode !== null && child?.exitCode !== undefined) {
      throw new Error(`${description}: process exited with code ${child.exitCode}`);
    }
    try {
      const value = await action();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await delay(250);
  }
  throw new Error(`${description} timed out${lastError ? `: ${lastError.message}` : ''}`);
};

const stopChild = async (child) => {
  if (!child || child.exitCode !== null) return;
  const closed = new Promise((resolve) => child.once('close', resolve));
  child.kill();
  await Promise.race([closed, delay(8_000)]);
  if (child.exitCode === null) {
    child.kill('SIGKILL');
    await Promise.race([closed, delay(2_000)]);
  }
};

const readJsonLines = (filePath) => {
  if (!fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
};

test('Phase D promotions, checkout, redemption concurrency, and mocked M-Pesa integration', {
  skip: !mongodPath || !fs.existsSync(mongodPath)
    ? 'Set PROMOTION_TEST_MONGOD_PATH to a MongoDB server executable for disposable replica-set tests.'
    : false,
  timeout: 240_000,
}, async (t) => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'huduma-phase-d-'));
  const databasePath = path.join(temporaryDirectory, 'mongo-data');
  const mongoLogPath = path.join(temporaryDirectory, 'mongod.log');
  const serverLogPath = path.join(temporaryDirectory, 'server.log');
  const mpesaCapturePath = path.join(temporaryDirectory, 'mpesa-mock.jsonl');
  const googleMockConfigPath = path.join(temporaryDirectory, 'google-mock.json');
  const googleMockCapturePath = path.join(temporaryDirectory, 'google-mock.jsonl');
  const uploadedFilePaths = [];
  fs.mkdirSync(databasePath);
  fs.writeFileSync(googleMockConfigPath, JSON.stringify({
    tokenMode: 'success',
    profileMode: 'success',
    profile: {
      sub: 'phase-d-default-google-sub',
      email: 'phase-d-default-google@example.test',
      email_verified: true,
      name: 'Mock Google User',
    },
  }));
  fs.writeFileSync(googleMockCapturePath, '');

  let mongoProcess;
  let serverProcess;
  let mongoClient;
  let serverOutput = '';
  let mongooseConnected = false;

  try {
    const mongoPort = await availablePort();
    const apiPort = await availablePort();
    const mongoUri = `mongodb://127.0.0.1:${mongoPort}/huduma_test_phase_d_${process.pid}?replicaSet=${replicaSetName}`;
    const directMongoUri = `mongodb://127.0.0.1:${mongoPort}/admin?directConnection=true`;
    const apiBase = `http://127.0.0.1:${apiPort}`;

    mongoProcess = spawn(mongodPath, [
      '--replSet', replicaSetName,
      '--dbpath', databasePath,
      '--port', String(mongoPort),
      '--bind_ip', '127.0.0.1',
      '--logpath', mongoLogPath,
      '--logappend',
    ], { stdio: 'ignore', windowsHide: true });
    mongoProcess.once('error', (error) => {
      serverOutput += `MongoDB process error: ${error.message}\n`;
    });

    const bootstrapClient = new MongoClient(directMongoUri, { serverSelectionTimeoutMS: 1_000 });
    await waitUntil('Disposable MongoDB startup', async () => {
      try {
        await bootstrapClient.connect();
        await bootstrapClient.db('admin').command({ ping: 1 });
        return true;
      } catch {
        return false;
      }
    }, mongoProcess);
    try {
      await bootstrapClient.db('admin').command({
        replSetInitiate: {
          _id: replicaSetName,
          members: [{ _id: 0, host: `127.0.0.1:${mongoPort}` }],
        },
      });
    } finally {
      await bootstrapClient.close();
    }

    await waitUntil('Disposable replica-set primary election', async () => {
      const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 1_000 });
      try {
        await client.connect();
        const hello = await client.db('admin').command({ hello: 1 });
        await client.close();
        return hello.isWritablePrimary === true;
      } catch {
        await client.close().catch(() => {});
        return false;
      }
    }, mongoProcess);

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5_000 });
    mongooseConnected = true;
    const mongoHello = await mongoose.connection.db.admin().command({ hello: 1 });
    assert.equal(mongoHello.setName, replicaSetName);
    assert.equal(mongoHello.isWritablePrimary, true);
    assert.match(mongoose.connection.name, /^huduma_test_phase_d_/);
    await mongoose.connection.dropDatabase();
    await Promise.all([
      Staff.init(),
      OAuthLoginGrant.init(),
      AdminAuditLog.init(),
      Promotion.init(),
      PromotionRedemption.init(),
      Payment.init(),
    ]);
    await mongoose.connection.db.collection('orders').createIndex(
      { buyer: 1, checkoutRequestId: 1, checkoutLineNumber: 1 },
      {
        unique: true,
        partialFilterExpression: { checkoutRequestId: { $type: 'string' } },
      },
    );

    const mockAdapterPath = path.resolve(__dirname, '..', 'test-support', 'mockMpesa.cjs');
    const mockGoogleAdapterPath = path.resolve(__dirname, '..', 'test-support', 'mockGoogleOAuth.cjs');
    serverProcess = spawn(process.execPath, [
      '--require', mockAdapterPath,
      '--require', mockGoogleAdapterPath,
      'server.js',
    ], {
      cwd: backendDirectory,
      windowsHide: true,
      env: {
        PATH: process.env.PATH || '',
        SystemRoot: process.env.SystemRoot || '',
        TEMP: temporaryDirectory,
        TMP: temporaryDirectory,
        NODE_ENV: 'test',
        PORT: String(apiPort),
        MONGO_URI: mongoUri,
        JWT_SECRET: jwtSecret,
        SESSION_SECRET: 'phase-d-integration-session-secret',
        ADMIN_EMAIL: ownerEmail,
        FRONTEND_URL: 'http://127.0.0.1:5173',
        GOOGLE_CLIENT_ID: 'phase-d-google-client-id',
        GOOGLE_CLIENT_SECRET: 'phase-d-google-client-secret',
        GOOGLE_TEST_MOCK_CONFIG: googleMockConfigPath,
        GOOGLE_TEST_MOCK_CAPTURE: googleMockCapturePath,
        MPESA_ENVIRONMENT: 'sandbox',
        MPESA_SHORTCODE: '123456',
        MPESA_PASSKEY: 'phase-d-fake-passkey',
        MPESA_CALLBACK_URL: 'https://example.invalid/api/mpesa/callback',
        MPESA_CONSUMER_KEY: 'phase-d-fake-consumer-key',
        MPESA_CONSUMER_SECRET: 'phase-d-fake-consumer-secret',
        PROMOTION_TEST_MPESA_CAPTURE: mpesaCapturePath,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverProcess.stdout.on('data', (chunk) => {
      serverOutput = `${serverOutput}${chunk}`.slice(-20_000);
      fs.appendFileSync(serverLogPath, chunk);
    });
    serverProcess.stderr.on('data', (chunk) => {
      serverOutput = `${serverOutput}${chunk}`.slice(-20_000);
      fs.appendFileSync(serverLogPath, chunk);
    });
    serverProcess.once('error', (error) => {
      serverOutput += `API process error: ${error.message}\n`;
    });

    await waitUntil('API server and isolated database connection', async () => {
      const response = await fetch(apiBase);
      const body = await response.json();
      if (!response.ok || body.database !== 'connected') {
        throw new Error(`API health responded with HTTP ${response.status}: ${JSON.stringify(body)}`);
      }
      return true;
    }, serverProcess, 45_000);

    const createStaff = async (email, role, googleId = '') => Staff.create({
      email,
      role,
      ...(googleId ? { googleId } : {}),
      name: role,
      isVerified: true,
    });
    const owner = await createStaff(ownerEmail, 'admin', 'phase-d-google-owner');
    const buyer1 = await createStaff('phase-d-buyer1@example.test', 'buyer');
    const buyer2 = await createStaff('phase-d-buyer2@example.test', 'buyer');
    const buyer3 = await createStaff('phase-d-buyer3@example.test', 'buyer');
    const seller = await createStaff('phase-d-seller@example.test', 'seller');
    await SellerApplication.create({
      applicant: seller._id,
      sellerType: 'business',
      status: 'approved',
    });
    const tokenFor = (user, authProvider = 'google') => jwt.sign({
      id: user._id.toString(),
      authProvider,
      tokenVersion: 0,
    }, jwtSecret, { expiresIn: '1h' });
    const ownerToken = tokenFor(owner);
    const sellerToken = tokenFor(seller);
    const buyerTokens = [
      tokenFor(buyer1),
      tokenFor(buyer2),
      tokenFor(buyer3),
    ];

    const api = async (route, token, { method = 'GET', body } = {}) => {
      const response = await fetch(`${apiBase}${route}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const responseBody = await response.json().catch(() => ({}));
      return { status: response.status, body: responseBody };
    };
    const uploadImage = async (route, token, fieldName, filename, mimeType, content, method = 'POST') => {
      const form = new FormData();
      form.append(fieldName, new Blob([content], { type: mimeType }), filename);
      const response = await fetch(`${apiBase}${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      return {
        status: response.status,
        body: await response.json().catch(() => ({})),
      };
    };
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const createPromotion = async (token, fields) => api('/api/admin/promotions', token, {
      method: 'POST',
      body: {
        name: fields.code,
        description: '',
        discountType: 'percentage',
        discountValue: 10,
        minOrderAmount: 0,
        maxDiscountAmount: null,
        expiresAt,
        usageLimit: null,
        perCustomerLimit: null,
        isActive: true,
        ...fields,
      },
    });
    const product = async (price, name) => {
      const _id = new mongoose.Types.ObjectId();
      await mongoose.connection.db.collection('products').insertOne({
        _id,
        name,
        description: '',
        price,
        discountPrice: null,
        stock: 100,
        variants: [],
        isActive: true,
        publicationStatus: 'published',
        visibility: 'public',
        seller: seller._id,
        createdAt: new Date(),
        updatedAt: new Date(),
        __v: 0,
      });
      return _id.toString();
    };
    const checkout = (token, productOrProducts, code, requestId) => api('/api/orders/checkout', token, {
      method: 'POST',
      body: {
        items: (Array.isArray(productOrProducts) ? productOrProducts : [productOrProducts])
          .map((productId) => ({ productId, quantity: 1 })),
        ...(code ? { couponCode: code } : {}),
        requestId,
      },
    });
    const validate = (token, productId, code) => api('/api/promotions/validate', token, {
      method: 'POST',
      body: { items: [{ productId, quantity: 1 }], code },
    });

    await t.test('OAuth handoff is tied to one saved browser session and remains single-use', async () => {
      const startOAuthSession = async () => {
        const response = await fetch(`${apiBase}/auth/google`, {
          redirect: 'manual',
          headers: { Referer: 'http://127.0.0.1:5173/login' },
        });
        assert.equal(response.status, 302);
        const setCookie = response.headers.get('set-cookie');
        assert.ok(setCookie, 'OAuth start must create a browser session cookie');
        assert.doesNotMatch(setCookie, /expires=/i, 'OAuth cookie should remain browser-session-only');
        const cookie = setCookie.split(';')[0];
        const cookieValue = decodeURIComponent(cookie.slice('connect.sid='.length));
        assert.match(cookieValue, /^s:/);
        const signedSessionId = cookieValue.slice(2);
        const sessionId = signedSessionId.slice(0, signedSessionId.lastIndexOf('.'));
        assert.ok(sessionId);
        return { cookie, sessionId };
      };
      const createGrant = async (sessionId, expiresAt) => {
        const code = crypto.randomBytes(32).toString('hex');
        await OAuthLoginGrant.create({
          codeHash: crypto.createHash('sha256').update(code).digest('hex'),
          browserSessionHash: crypto.createHash('sha256').update(sessionId).digest('hex'),
          userId: buyer1._id,
          provider: 'Google',
          expiresAt,
        });
        return code;
      };
      const exchange = async (code, cookie) => {
        const response = await fetch(`${apiBase}/api/auth/session`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(cookie ? { Cookie: cookie } : {}),
          },
          body: JSON.stringify({ code }),
        });
        return { status: response.status, body: await response.json().catch(() => ({})) };
      };

      const browser = await startOAuthSession();
      const persistedSession = await mongoose.connection.db
        .collection('sessions')
        .findOne({ _id: browser.sessionId });
      assert.ok(persistedSession, 'OAuth browser session must be persisted in MongoDB');
      const remainingLifetime = new Date(persistedSession.expires).getTime() - Date.now();
      assert.ok(remainingLifetime > 13 * 24 * 60 * 60 * 1000);
      assert.ok(remainingLifetime <= 14 * 24 * 60 * 60 * 1000);

      const unrelatedBrowser = await startOAuthSession();
      const validCode = await createGrant(browser.sessionId, new Date(Date.now() + 60_000));
      const wrongSession = await exchange(validCode, unrelatedBrowser.cookie);
      assert.equal(wrongSession.status, 401);

      const validExchange = await exchange(validCode, browser.cookie);
      assert.equal(validExchange.status, 200, JSON.stringify(validExchange.body));
      assert.ok(validExchange.body.token);
      assert.equal(validExchange.body.user.id, buyer1._id.toString());
      assert.equal((await exchange(validCode, browser.cookie)).status, 401);

      const concurrentCode = await createGrant(browser.sessionId, new Date(Date.now() + 60_000));
      const concurrentExchanges = await Promise.all([
        exchange(concurrentCode, browser.cookie),
        exchange(concurrentCode, browser.cookie),
      ]);
      assert.deepEqual(
        concurrentExchanges.map((result) => result.status).sort(),
        [200, 401],
      );

      const expiredCode = await createGrant(browser.sessionId, new Date(Date.now() - 1_000));
      assert.equal((await exchange(expiredCode, browser.cookie)).status, 401);
    });

    await t.test('Google callback validates state, mocks provider exchange, and preserves account flows', async (t) => {
      const readGoogleEvents = () => fs.readFileSync(googleMockCapturePath, 'utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      const setGoogleMock = (overrides = {}) => {
        fs.writeFileSync(googleMockConfigPath, JSON.stringify({
          tokenMode: 'success',
          profileMode: 'success',
          profile: {
            sub: 'phase-d-default-google-sub',
            email: 'phase-d-default-google@example.test',
            email_verified: true,
            name: 'Mock Google User',
          },
          ...overrides,
        }));
      };
      const cookieFrom = (response, name) => {
        const values = response.headers.getSetCookie
          ? response.headers.getSetCookie()
          : [response.headers.get('set-cookie') || ''];
        const value = values.join(',');
        const match = value.match(new RegExp(`(?:^|,\\s*)${name}=([^;,\\s]+)`));
        return match ? `${name}=${match[1]}` : '';
      };
      const startFlow = async (referer = 'http://127.0.0.1:5173/login') => {
        const response = await fetch(`${apiBase}/auth/google`, {
          redirect: 'manual',
          headers: { Referer: referer },
        });
        assert.equal(response.status, 302);
        const authorizationUrl = new URL(response.headers.get('location'));
        assert.equal(authorizationUrl.origin, 'https://accounts.google.com');
        const cookie = cookieFrom(response, 'connect.sid');
        assert.ok(cookie);
        const state = authorizationUrl.searchParams.get('state');
        assert.match(state, /^[a-f0-9]{64}$/);
        const cookieValue = decodeURIComponent(cookie.slice('connect.sid='.length));
        const signedSessionId = cookieValue.slice(2);
        const sessionId = signedSessionId.slice(0, signedSessionId.lastIndexOf('.'));
        assert.ok(sessionId);
        return { cookie, state, sessionId };
      };
      const callback = async ({ flow, code, state }) => {
        const healthResponse = await fetch(apiBase);
        const health = await healthResponse.json();
        assert.equal(
          health.database,
          'connected',
          `Isolated test database must be connected before Google callback. ${serverOutput.slice(-3_000)}`,
        );
        await mongoose.connection.db.admin().command({ ping: 1 });

        const query = new URLSearchParams();
        if (code !== undefined) query.set('code', code);
        const callbackState = state === null
          ? undefined
          : state === undefined
            ? flow.state
            : state;
        if (callbackState !== undefined) query.set('state', callbackState);
        const response = await fetch(`${apiBase}/auth/google/callback?${query}`, {
          redirect: 'manual',
          headers: { Cookie: flow.cookie },
        });
        return {
          response,
          location: new URL(response.headers.get('location')),
        };
      };
      const exchangeHandoff = async (callbackResult) => {
        const handoffCode = callbackResult.location.searchParams.get('code');
        const sessionCookie = cookieFrom(callbackResult.response, 'connect.sid');
        assert.match(handoffCode || '', /^[a-f0-9]{64}$/);
        assert.ok(sessionCookie, 'successful callback must persist the authenticated session');
        const response = await fetch(`${apiBase}/api/auth/session`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: sessionCookie,
          },
          body: JSON.stringify({ code: handoffCode }),
        });
        return { handoffCode, sessionCookie, status: response.status, body: await response.json() };
      };
      const assertSafeFailure = (result) => {
        assert.equal(result.response.status, 302);
        assert.equal(result.location.origin, 'http://127.0.0.1:5173');
        assert.equal(result.location.pathname, '/login');
        assert.equal(result.location.searchParams.get('error'), 'google_authentication_failed');
        assert.equal(result.location.searchParams.has('code'), false);
        assert.equal(result.location.searchParams.has('access_token'), false);
        assert.equal(result.location.searchParams.size, 1);
      };

      const linkedEmail = 'phase-d-google-link@example.test';
      const unlinkedUser = await createStaff(linkedEmail, 'buyer');
      setGoogleMock({
        profile: {
          sub: 'phase-d-google-linked-sub',
          email: linkedEmail,
          email_verified: true,
          name: 'Linked Google Account',
        },
      });
      const linkFlow = await startFlow();
      const linkedCallback = await callback({ flow: linkFlow, code: 'valid-provider-code-link' });
      assert.equal(linkedCallback.response.status, 302);
      assert.equal(linkedCallback.location.origin, 'http://127.0.0.1:5173');
      assert.equal(linkedCallback.location.pathname, '/auth/callback');
      assert.notEqual(linkedCallback.location.searchParams.get('code'), 'valid-provider-code-link');
      assert.equal(linkedCallback.location.searchParams.has('access_token'), false);
      const linkedExchange = await exchangeHandoff(linkedCallback);
      assert.equal(linkedExchange.status, 200);
      assert.equal(linkedExchange.body.user.id, unlinkedUser.id);
      assert.equal((await Staff.find({ email: linkedEmail })).length, 1);
      assert.equal((await Staff.findById(unlinkedUser.id)).googleId, 'phase-d-google-linked-sub');

      const eventCountBeforeReplay = readGoogleEvents().filter((event) => event.type === 'token').length;
      const replayedCallback = await callback({ flow: linkFlow, code: 'valid-provider-code-link' });
      assertSafeFailure(replayedCallback);
      assert.equal(readGoogleEvents().filter((event) => event.type === 'token').length, eventCountBeforeReplay);

      const existingLoginFlow = await startFlow();
      const existingLoginCallback = await callback({
        flow: existingLoginFlow,
        code: 'valid-provider-code-existing',
      });
      assert.equal(existingLoginCallback.location.pathname, '/auth/callback');
      const existingLogin = await exchangeHandoff(existingLoginCallback);
      assert.equal(existingLogin.status, 200);
      assert.equal(existingLogin.body.user.id, unlinkedUser.id);
      assert.equal((await Staff.find({ googleId: 'phase-d-google-linked-sub' })).length, 1);

      const replayedAuthorizationCodeFlow = await startFlow();
      const profileRequestsBeforeCodeReplay = readGoogleEvents().filter((event) => event.type === 'profile').length;
      const replayedAuthorizationCode = await callback({
        flow: replayedAuthorizationCodeFlow,
        code: 'valid-provider-code-link',
      });
      assertSafeFailure(replayedAuthorizationCode);
      assert.equal(
        readGoogleEvents().filter((event) => event.type === 'profile').length,
        profileRequestsBeforeCodeReplay,
      );

      setGoogleMock({
        profile: {
          sub: 'phase-d-google-new-sub',
          email: 'phase-d-google-new@example.test',
          email_verified: true,
          name: 'New Google Account',
        },
      });
      const newUserFlow = await startFlow('https://untrusted.example/login');
      const newUserCallback = await callback({ flow: newUserFlow, code: 'valid-provider-code-new' });
      assert.equal(newUserCallback.location.origin, 'http://127.0.0.1:5173');
      assert.equal(newUserCallback.location.pathname, '/auth/callback');
      const newUserLogin = await exchangeHandoff(newUserCallback);
      assert.equal(newUserLogin.status, 200);
      const newGoogleUser = await Staff.findOne({ email: 'phase-d-google-new@example.test' });
      assert.ok(newGoogleUser);
      assert.equal(newGoogleUser.googleId, 'phase-d-google-new-sub');
      assert.equal(newGoogleUser.role, 'buyer');

      const unverifiedAccount = await createStaff('phase-d-google-unverified@example.test', 'buyer');
      setGoogleMock({
        profile: {
          sub: 'phase-d-google-unverified-sub',
          email: unverifiedAccount.email,
          email_verified: false,
          name: 'Unverified Google Account',
        },
      });
      const unverifiedFlow = await startFlow();
      const unverifiedCallback = await callback({
        flow: unverifiedFlow,
        code: 'unverified-provider-code',
      });
      assertSafeFailure(unverifiedCallback);
      assert.equal((await Staff.findById(unverifiedAccount.id)).googleId, undefined);
      assert.equal(await Staff.countDocuments({ googleId: 'phase-d-google-unverified-sub' }), 0);

      const missingCodeFlow = await startFlow();
      const missingCode = await callback({ flow: missingCodeFlow, code: undefined });
      assertSafeFailure(missingCode);

      const missingStateFlow = await startFlow();
      const missingState = await callback({ flow: missingStateFlow, code: 'missing-state-code', state: null });
      assertSafeFailure(missingState);

      const mismatchedStateFlow = await startFlow();
      const tokensBeforeMismatch = readGoogleEvents().filter((event) => event.type === 'token').length;
      const mismatchedState = await callback({
        flow: mismatchedStateFlow,
        code: 'mismatched-state-code',
        state: `${mismatchedStateFlow.state}0`,
      });
      assertSafeFailure(mismatchedState);
      assert.equal(readGoogleEvents().filter((event) => event.type === 'token').length, tokensBeforeMismatch);

      const expiredStateFlow = await startFlow();
      const sessionRecord = await mongoose.connection.db.collection('sessions')
        .findOne({ _id: expiredStateFlow.sessionId });
      assert.ok(sessionRecord, 'OAuth state must be stored in the isolated MongoDB session.');
      const storedSession = typeof sessionRecord.session === 'string'
        ? JSON.parse(sessionRecord.session)
        : sessionRecord.session;
      assert.ok(storedSession.googleOAuthState);
      storedSession.googleOAuthState.expiresAt = Date.now() - 1;
      const updatedSession = await mongoose.connection.db.collection('sessions').updateOne(
        { _id: expiredStateFlow.sessionId },
        { $set: { session: JSON.stringify(storedSession) } },
      );
      assert.equal(updatedSession.matchedCount, 1);
      const expiredState = await callback({ flow: expiredStateFlow, code: 'expired-state-code' });
      assertSafeFailure(expiredState);

      setGoogleMock({ tokenMode: 'fail' });
      const invalidCodeFlow = await startFlow();
      const invalidCode = await callback({ flow: invalidCodeFlow, code: 'invalid-provider-code' });
      assertSafeFailure(invalidCode);

      setGoogleMock({ tokenMode: 'missing-token' });
      const missingTokenFlow = await startFlow();
      const missingToken = await callback({
        flow: missingTokenFlow,
        code: 'missing-access-token-code',
      });
      assertSafeFailure(missingToken);

      setGoogleMock({ tokenMode: 'unavailable' });
      const unavailableTokenFlow = await startFlow('https://untrusted.example/login');
      const unavailableToken = await callback({
        flow: unavailableTokenFlow,
        code: 'token-endpoint-failure-code',
      });
      assertSafeFailure(unavailableToken);

      setGoogleMock({
        profileMode: 'malformed',
        profile: {},
      });
      const malformedProfileFlow = await startFlow();
      const malformedProfile = await callback({
        flow: malformedProfileFlow,
        code: 'malformed-provider-profile-code',
      });
      assertSafeFailure(malformedProfile);

      const mockEvents = readGoogleEvents();
      assert.ok(mockEvents.some((event) => event.type === 'profile' && event.tokenProvided));
      assert.ok(mockEvents.every((event) => !('accessToken' in event) && !('clientSecret' in event)));
      for (const sensitiveMarker of [
        'phase-d-google-client-secret',
        'test-only-google-access-token',
        'valid-provider-code-link',
        'valid-provider-code-existing',
        'valid-provider-code-new',
        'invalid-provider-code',
        'missing-access-token-code',
        'token-endpoint-failure-code',
        'malformed-provider-profile-code',
      ]) {
        assert.equal(serverOutput.includes(sensitiveMarker), false);
      }
    });

    await t.test('uploads reject active content and serve valid raster images safely', async () => {
      const validPng = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lfsAAAAASUVORK5CYII=',
        'base64',
      );
      const rejectedSvg = await uploadImage(
        '/api/posts', buyerTokens[0], 'image', 'unsafe.svg', 'image/svg+xml',
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      );
      assert.equal(rejectedSvg.status, 400);
      const rejectedHtml = await uploadImage(
        '/api/posts', buyerTokens[0], 'image', 'unsafe.html', 'text/html',
        '<script>alert(1)</script>',
      );
      assert.equal(rejectedHtml.status, 400);
      const disguisedSvg = await uploadImage(
        '/api/posts', buyerTokens[0], 'image', 'unsafe.png', 'image/png',
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      );
      assert.equal(disguisedSvg.status, 400);

      const legacyActiveFile = path.join(backendDirectory, 'uploads', `security-test-${process.pid}.html`);
      fs.writeFileSync(legacyActiveFile, '<script>alert(1)</script>');
      uploadedFilePaths.push(legacyActiveFile);
      const legacyResponse = await fetch(`${apiBase}/uploads/${path.basename(legacyActiveFile)}`);
      assert.equal(legacyResponse.status, 404);

      const postUpload = await uploadImage(
        '/api/posts', buyerTokens[0], 'image', 'product.png', 'image/png', validPng,
      );
      assert.equal(postUpload.status, 201, JSON.stringify(postUpload.body));
      const postImagePath = postUpload.body.data.image;
      assert.match(postImagePath, /^\/uploads\/\d+-[a-f0-9]{32}\.png$/);
      uploadedFilePaths.push(path.join(backendDirectory, 'uploads', postImagePath.slice('/uploads/'.length)));
      const servedPostImage = await fetch(`${apiBase}${postImagePath}`);
      assert.equal(servedPostImage.status, 200);
      assert.equal(servedPostImage.headers.get('content-type'), 'image/png');
      assert.equal(servedPostImage.headers.get('x-content-type-options'), 'nosniff');
      assert.match(servedPostImage.headers.get('content-security-policy'), /sandbox/);

      const avatarUpload = await uploadImage(
        '/api/users/me', buyerTokens[0], 'avatar', 'avatar.png', 'image/png', validPng, 'PATCH',
      );
      assert.equal(avatarUpload.status, 200, JSON.stringify(avatarUpload.body));
      const avatarPath = avatarUpload.body.data.avatar;
      uploadedFilePaths.push(path.join(backendDirectory, 'uploads', avatarPath.slice('/uploads/'.length)));
      assert.equal((await fetch(`${apiBase}${avatarPath}`)).headers.get('content-type'), 'image/png');

      const productImageUpload = await uploadImage(
        '/api/admin/products/image', ownerToken, 'image', 'featured.png', 'image/png', validPng,
      );
      assert.equal(productImageUpload.status, 201, JSON.stringify(productImageUpload.body));
      const productImagePath = productImageUpload.body.image;
      uploadedFilePaths.push(path.join(backendDirectory, 'uploads', productImagePath.slice('/uploads/'.length)));
      assert.equal((await fetch(`${apiBase}${productImagePath}`)).headers.get('content-type'), 'image/png');
    });

    await t.test('Staff enumeration is admin-only and account responses use a safe allow-list', async () => {
      const managedStaff = await Staff.create({
        email: 'phase-d-security-managed@example.test',
        password: 'stored-password-hash',
        googleId: 'private-provider-id',
        otp: 'private-otp',
        otpExpiry: new Date(Date.now() + 60_000),
        tokenVersion: 8,
        role: 'buyer',
        name: 'Managed test account',
        isVerified: true,
        deliveryAddresses: [{
          recipientName: 'Private Recipient',
          phone: '254700000000',
          addressLine: 'Private Street',
          city: 'Nairobi',
          county: 'Nairobi',
        }],
      });

      assert.equal((await api('/api/users', '')).status, 401);
      assert.equal((await api('/api/users', buyerTokens[0])).status, 403);
      assert.equal((await api('/api/users', sellerToken)).status, 403);

      const expectedFields = new Set([
        '_id', 'id', 'email', 'name', 'role', 'department',
        'isActive', 'isVerified', 'avatar', 'lastLoginAt', 'loginCount',
        'createdAt', 'updatedAt',
      ]);
      const sensitiveFields = [
        'password', 'otp', 'otpExpiry', 'otpAttempts', 'tokenVersion',
        'googleId', 'facebookId', 'linkedinId', 'githubId', 'tiktokId',
        'wishlistProductIds', 'deliveryAddresses',
      ];
      for (const route of ['/api/users', '/api/auth/admin/users']) {
        const response = await api(route, ownerToken);
        assert.equal(response.status, 200, JSON.stringify(response.body));
        const account = response.body.users.find((item) => item.email === managedStaff.email);
        assert.ok(account);
        assert.deepEqual(Object.keys(account).sort(), [...expectedFields].sort());
        for (const field of sensitiveFields) assert.equal(account[field], undefined);
      }

      const roleChange = await api(`/api/auth/admin/users/${managedStaff.id}/role`, ownerToken, {
        method: 'PATCH',
        body: { role: 'seller' },
      });
      assert.equal(roleChange.status, 200, JSON.stringify(roleChange.body));
      const statusChange = await api(`/api/auth/admin/users/${managedStaff.id}/status`, ownerToken, {
        method: 'PATCH',
        body: { isActive: false },
      });
      assert.equal(statusChange.status, 200, JSON.stringify(statusChange.body));
    });

    await t.test('Buyer trending uses recent paid sales and current wishlists', async () => {
      const salesProduct = await product(100, 'Trending by purchases');
      const savedProduct = await product(100, 'Trending by saves');
      const noSignalProduct = await product(100, 'No eligible activity');
      const hiddenProduct = await product(100, 'Hidden despite sales');
      const now = new Date();
      const oldDate = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);

      await Promise.all([
        Staff.updateOne({ _id: buyer1._id }, { $addToSet: { wishlistProductIds: { $each: [salesProduct, savedProduct] } } }),
        Staff.updateOne({ _id: buyer2._id }, { $addToSet: { wishlistProductIds: savedProduct } }),
        Staff.updateOne({ _id: buyer3._id }, { $addToSet: { wishlistProductIds: savedProduct } }),
        mongoose.connection.db.collection('products').updateOne(
          { _id: new mongoose.Types.ObjectId(hiddenProduct) },
          { $set: { visibility: 'hidden' } },
        ),
      ]);
      await mongoose.connection.db.collection('orders').insertMany([
        { buyer: buyer1._id, seller: seller._id, product: new mongoose.Types.ObjectId(salesProduct), quantity: 3, status: 'delivered', paymentStatus: 'paid', createdAt: now },
        { buyer: buyer2._id, seller: seller._id, product: new mongoose.Types.ObjectId(salesProduct), quantity: 1, status: 'shipped', paymentStatus: 'paid', createdAt: now },
        { buyer: buyer1._id, seller: seller._id, product: new mongoose.Types.ObjectId(savedProduct), quantity: 1, status: 'delivered', paymentStatus: 'paid', createdAt: now },
        { buyer: buyer1._id, seller: seller._id, product: new mongoose.Types.ObjectId(noSignalProduct), quantity: 4, status: 'delivered', paymentStatus: 'unpaid', createdAt: now },
        { buyer: buyer1._id, seller: seller._id, product: new mongoose.Types.ObjectId(noSignalProduct), quantity: 4, status: 'delivered', paymentStatus: 'paid', createdAt: oldDate },
        { buyer: buyer1._id, seller: seller._id, product: new mongoose.Types.ObjectId(noSignalProduct), quantity: 4, status: 'cancelled', paymentStatus: 'paid', createdAt: now },
        { buyer: buyer1._id, seller: seller._id, product: new mongoose.Types.ObjectId(hiddenProduct), quantity: 5, status: 'delivered', paymentStatus: 'paid', createdAt: now },
      ]);

      const anonymous = await api('/api/buyer/trending', '');
      const sellerAccess = await api('/api/buyer/trending', sellerToken);
      const adminAccess = await api('/api/buyer/trending', ownerToken);
      assert.equal(anonymous.status, 401);
      assert.equal(sellerAccess.status, 200);
      assert.equal(adminAccess.status, 403);

      const response = await api('/api/buyer/trending', buyerTokens[0]);
      assert.equal(response.status, 200, JSON.stringify(response.body));
      assert.deepEqual(response.body.data.map((item) => item._id), [salesProduct, savedProduct]);
      assert.equal(response.body.data.some((item) => item._id === noSignalProduct), false);
      assert.equal(response.body.data.some((item) => item._id === hiddenProduct), false);

      const trendIds = [salesProduct, savedProduct, noSignalProduct, hiddenProduct]
        .map((id) => new mongoose.Types.ObjectId(id));
      await Promise.all([
        mongoose.connection.db.collection('orders').deleteMany({ product: { $in: trendIds } }),
        Staff.updateMany({}, { $pull: { wishlistProductIds: { $in: trendIds } } }),
      ]);
      const empty = await api('/api/buyer/trending', buyerTokens[0]);
      assert.equal(empty.status, 200);
      assert.deepEqual(empty.body.data, []);
    });

    await t.test('administrator creation and customer authorization', async () => {
      const unauthorizedCreate = await createPromotion(buyerTokens[0], {
        code: 'UNAUTH01',
      });
      assert.equal(unauthorizedCreate.status, 403);

      const anonymousCreate = await createPromotion('', { code: 'ANON001' });
      assert.equal(anonymousCreate.status, 401);

      const created = await createPromotion(ownerToken, {
        code: 'ADMIN001',
        discountType: 'fixed',
        discountValue: 25,
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));

      const unauthorizedUpdate = await api(`/api/admin/promotions/${created.body.data._id}`, buyerTokens[0], {
        method: 'PATCH',
        body: { isActive: false },
      });
      assert.equal(unauthorizedUpdate.status, 403);
    });

    await t.test('public registration cannot grant seller or admin roles and buyer role survives OTP login', async () => {
      let verifiedBuyerToken;
      for (const requestedRole of ['seller', 'admin']) {
        const email = `phase-d-public-${requestedRole}@example.test`;
        const password = 'Test-Only-Password-123!';
        const registration = await api('/api/auth/register', '', {
          method: 'POST',
          body: { email, password, role: requestedRole },
        });
        assert.equal(registration.status, 201, JSON.stringify(registration.body));
        const account = await Staff.findOne({ email });
        assert.equal(account.role, 'buyer');

        const verification = await api('/api/auth/verify-otp', '', {
          method: 'POST',
          body: { email, otp: account.otp },
        });
        assert.equal(verification.status, 200, JSON.stringify(verification.body));
        assert.equal(verification.body.user.role, 'buyer');
        if (requestedRole === 'seller') verifiedBuyerToken = verification.body.token;
      }

      const login = await api('/api/auth/login', '', {
        method: 'POST',
        body: { email: 'phase-d-public-seller@example.test', password: 'Test-Only-Password-123!' },
      });
      assert.equal(login.status, 200, JSON.stringify(login.body));
      assert.equal(login.body.requiresOTP, true);
      const loginAccount = await Staff.findOne({ email: 'phase-d-public-seller@example.test' });
      const loginVerification = await api('/api/auth/verify-otp', '', {
        method: 'POST',
        body: { email: loginAccount.email, otp: loginAccount.otp },
      });
      assert.equal(loginVerification.status, 200, JSON.stringify(loginVerification.body));
      assert.equal(loginVerification.body.user.role, 'buyer');
      verifiedBuyerToken = loginVerification.body.token;

      assert.equal((await api('/api/auth/products/manage', verifiedBuyerToken)).status, 403);
      assert.equal((await api('/api/auth/admin/settings', verifiedBuyerToken)).status, 403);
      assert.equal((await api('/api/auth/products/manage', sellerToken)).status, 200);
      assert.equal((await api('/api/auth/admin/settings', sellerToken)).status, 403);
      assert.equal((await api('/api/auth/admin/settings', ownerToken)).status, 200);
      assert.equal((await api('/api/buyer/addresses', verifiedBuyerToken)).status, 200);
      assert.equal((await api('/api/buyer/addresses', sellerToken)).status, 200);
      assert.equal((await api('/api/users/me/addresses', verifiedBuyerToken)).status, 200);
      assert.equal((await api('/api/auth/admin/seller-applications', ownerToken)).status, 200);
      assert.equal((await api('/api/auth/admin/seller-applications', sellerToken)).status, 403);
      assert.equal((await api('/api/auth/admin/stats', ownerToken)).status, 200);
      assert.equal((await api('/api/auth/admin/stats', sellerToken)).status, 403);
      assert.equal((await api('/api/auth/me', verifiedBuyerToken)).status, 200);
      const logoutResponse = await api('/api/auth/logout', verifiedBuyerToken, {
        method: 'POST',
        body: {},
      });
      assert.equal(logoutResponse.status, 200);
      assert.equal((await api('/api/auth/me', verifiedBuyerToken)).status, 401);

      const resetEmail = 'phase-d-public-seller@example.test';
      const resetRequest = await api('/api/auth/forgot-password', '', {
        method: 'POST',
        body: { email: resetEmail },
      });
      assert.equal(resetRequest.status, 202);
      assert.match(resetRequest.body.message, /If an eligible account exists/);

      const resetCode = '246810';
      const resetCodeHash = crypto.createHmac('sha256', jwtSecret)
        .update(`${resetEmail}:${resetCode}`)
        .digest('hex');
      await Staff.updateOne(
        { email: resetEmail },
        {
          $set: {
            passwordResetOtpHash: resetCodeHash,
            passwordResetOtpExpiresAt: new Date(Date.now() + 60_000),
            passwordResetOtpAttempts: 0,
          },
        }
      );
      const wrongResetCode = await api('/api/auth/reset-password', '', {
        method: 'POST',
        body: {
          email: resetEmail,
          otp: '111111',
          newPassword: 'Reset-Password-123!',
        },
      });
      assert.equal(wrongResetCode.status, 400);
      const resetAttempts = await Staff.findOne({ email: resetEmail })
        .select('+passwordResetOtpAttempts');
      assert.equal(resetAttempts.passwordResetOtpAttempts, 1);

      const resetAccountBefore = await Staff.findOne({ email: resetEmail }).select('tokenVersion');
      const passwordReset = await api('/api/auth/reset-password', '', {
        method: 'POST',
        body: {
          email: resetEmail,
          otp: resetCode,
          newPassword: 'Reset-Password-123!',
        },
      });
      assert.equal(passwordReset.status, 200, JSON.stringify(passwordReset.body));

      const resetAccountAfter = await Staff.findOne({ email: resetEmail })
        .select('+passwordResetOtpHash tokenVersion password');
      assert.equal(await bcrypt.compare('Reset-Password-123!', resetAccountAfter.password), true);
      assert.equal(resetAccountAfter.tokenVersion, resetAccountBefore.tokenVersion + 1);
      assert.equal(resetAccountAfter.passwordResetOtpHash, null);

      const reusedResetCode = await api('/api/auth/reset-password', '', {
        method: 'POST',
        body: {
          email: resetEmail,
          otp: resetCode,
          newPassword: 'Another-Password-123!',
        },
      });
      assert.equal(reusedResetCode.status, 400);

      const oldPasswordLogin = await api('/api/auth/login', '', {
        method: 'POST',
        body: { email: resetEmail, password: 'Test-Only-Password-123!' },
      });
      assert.equal(oldPasswordLogin.status, 401);
      const newPasswordLogin = await api('/api/auth/login', '', {
        method: 'POST',
        body: { email: resetEmail, password: 'Reset-Password-123!' },
      });
      assert.equal(newPasswordLogin.status, 200, JSON.stringify(newPasswordLogin.body));
    });

    await t.test('homepage CMS validates admin banners and publishes ordered visible sections', async () => {
      const readSettings = await api('/api/auth/admin/settings', ownerToken);
      assert.equal(readSettings.status, 200);
      const sections = readSettings.body.settings.homeSections;
      const firstSection = sections.map((section) => (
        section.key === 'categories'
          ? { ...section, visible: false, displayOrder: 80 }
          :           section.key === 'catalog'
            ? { ...section, displayOrder: 1 }
            : section
      ));
      const banners = [
        {
          title: 'First banner',
          description: 'First banner description.',
          imageUrl: '/uploads/171234-first.webp',
          buttonLabel: 'Explore',
          destination: '#public-catalog',
          visible: true,
          displayOrder: 20,
        },
        {
          title: 'Second banner',
          description: 'Second banner description.',
          imageUrl: '/uploads/171235-second.png',
          buttonLabel: 'Create account',
          destination: '/register',
          visible: true,
          displayOrder: 10,
        },
      ];
      const created = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeBanners: banners, homeSections: firstSection },
      });
      assert.equal(created.status, 200, JSON.stringify(created.body));
      assert.equal(created.body.settings.homeBanners.length, 2);

      const publicCatalog = await api('/api/public/catalog', '');
      assert.equal(publicCatalog.status, 200, JSON.stringify(publicCatalog.body));
      assert.deepEqual(publicCatalog.body.settings.homeBanners.map((banner) => banner.title), [
        'Second banner',
        'First banner',
      ]);
      assert.equal(publicCatalog.body.settings.homeSections[0].key, 'catalog');
      assert.equal(publicCatalog.body.settings.homeSections.some((section) => section.key === 'categories'), false);

      const savedBanners = created.body.settings.homeBanners;
      const updatedBanners = [
        { ...savedBanners[0], title: 'Edited first banner', buttonLabel: 'Shop now', displayOrder: 5 },
        { ...savedBanners[1], visible: false, displayOrder: 10 },
      ];
      const updated = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeBanners: updatedBanners },
      });
      assert.equal(updated.status, 200, JSON.stringify(updated.body));
      assert.equal(updated.body.settings.homeBanners.find((banner) => banner._id === savedBanners[0]._id).title, 'Edited first banner');
      const updatedPublicCatalog = await api('/api/public/catalog', '');
      assert.deepEqual(updatedPublicCatalog.body.settings.homeBanners.map((banner) => banner.title), ['Edited first banner']);

      const invalidDestination = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeBanners: [{ ...updatedBanners[0], destination: 'javascript:alert(1)' }] },
      });
      assert.equal(invalidDestination.status, 400);
      const invalidImage = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeBanners: [{ ...updatedBanners[0], imageUrl: 'https://outside.example/image.webp' }] },
      });
      assert.equal(invalidImage.status, 400);
      const invalidSection = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeSections: firstSection.map((section, index) => (
          index === 0 ? { ...section, key: 'popular-products' } : section
        )) },
      });
      assert.equal(invalidSection.status, 400);

      const buyerUpdate = await api('/api/auth/admin/settings', buyerTokens[0], {
        method: 'PATCH',
        body: { homeBanners: [] },
      });
      assert.equal(buyerUpdate.status, 403);
      const anonymousUpdate = await api('/api/auth/admin/settings', '', {
        method: 'PATCH',
        body: { homeSections: firstSection },
      });
      assert.equal(anonymousUpdate.status, 401);

      const ownerImageUpload = await api('/api/admin/products/image', ownerToken, { method: 'POST' });
      assert.equal(ownerImageUpload.status, 400);
      const buyerImageUpload = await api('/api/admin/products/image', buyerTokens[0], { method: 'POST' });
      assert.equal(buyerImageUpload.status, 403);
      const anonymousImageUpload = await api('/api/admin/products/image', '', { method: 'POST' });
      assert.equal(anonymousImageUpload.status, 401);
      const spoofedImage = new FormData();
      spoofedImage.append('image', new Blob(['not an image'], { type: 'image/png' }), 'banner.png');
      const rejectedImage = await fetch(`${apiBase}/api/admin/products/image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerToken}` },
        body: spoofedImage,
      });
      assert.equal(rejectedImage.status, 400);

      const removeBanner = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeBanners: [updatedBanners[0]] },
      });
      assert.equal(removeBanner.status, 200);
      assert.equal(removeBanner.body.settings.homeBanners.length, 1);
    });

    await t.test('homepage hero exposes only eligible products and persists Admin-controlled modes', async () => {
      const suspendedSeller = await createStaff('phase-d-suspended-hero-seller@example.test', 'seller');
      await SellerApplication.create({
        applicant: suspendedSeller._id,
        sellerType: 'business',
        status: 'suspended',
      });
      const createdAt = new Date();
      const insertHeroProduct = async (sellerId, name, overrides = {}) => {
        const _id = new mongoose.Types.ObjectId();
        await mongoose.connection.db.collection('products').insertOne({
          _id,
          name,
          description: `${name} description`,
          price: 250,
          stock: 10,
          variants: [],
          isActive: true,
          publicationStatus: 'published',
          visibility: 'public',
          seller: sellerId,
          createdAt,
          updatedAt: createdAt,
          ...overrides,
        });
        return _id.toString();
      };
      const olderProductId = await insertHeroProduct(
        seller._id,
        'Older eligible hero item',
        { createdAt: new Date(createdAt.getTime() - 60_000) },
      );
      const latestProductId = await insertHeroProduct(
        seller._id,
        'Latest eligible hero item',
        { createdAt: new Date(createdAt.getTime() + 60_000) },
      );
      const suspendedProductId = await insertHeroProduct(suspendedSeller._id, 'Suspended seller listing');
      await insertHeroProduct(seller._id, 'Draft hero item', { publicationStatus: 'draft' });
      await insertHeroProduct(seller._id, 'Hidden hero item', { visibility: 'hidden' });
      await insertHeroProduct(seller._id, 'Inactive hero item', { isActive: false });
      await insertHeroProduct(seller._id, 'Out of stock hero item', { stock: 0 });

      const automaticHero = {
        mode: 'automatic',
        enabled: true,
        title: 'The latest',
        subtitle: 'Newest approved listings.',
        productId: null,
        imageUrl: '',
        buttonLabel: 'Shop now',
        destination: '#public-catalog',
      };
      const savedAutomatic = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeHero: automaticHero },
      });
      assert.equal(savedAutomatic.status, 200, JSON.stringify(savedAutomatic.body));
      const publicCatalog = await api('/api/public/catalog', '');
      assert.equal(publicCatalog.status, 200, JSON.stringify(publicCatalog.body));
      assert.equal(publicCatalog.body.settings.homeHero.mode, 'automatic');
      assert.equal(publicCatalog.body.heroProducts[0]._id, latestProductId);
      const publicHeroNames = publicCatalog.body.heroProducts.map((item) => item.name);
      assert.ok(publicHeroNames.includes('Older eligible hero item'));
      for (const hiddenName of [
        'Suspended seller listing',
        'Draft hero item',
        'Hidden hero item',
        'Inactive hero item',
        'Out of stock hero item',
      ]) {
        assert.equal(publicHeroNames.includes(hiddenName), false, `${hiddenName} must not appear in the hero`);
      }

      const adminProducts = await api('/api/auth/admin/homepage-products?search=eligible%20hero', ownerToken);
      assert.equal(adminProducts.status, 200);
      assert.deepEqual(adminProducts.body.products.map((item) => item._id), [latestProductId, olderProductId]);
      assert.equal((await api('/api/auth/admin/homepage-products', buyerTokens[0])).status, 403);

      const productHero = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeHero: { ...automaticHero, mode: 'product', productId: olderProductId } },
      });
      assert.equal(productHero.status, 200, JSON.stringify(productHero.body));
      const manualCatalog = await api('/api/public/catalog', '');
      assert.equal(manualCatalog.body.settings.homeHero.mode, 'product');
      assert.equal(manualCatalog.body.heroProduct._id, olderProductId);
      assert.deepEqual(manualCatalog.body.heroProducts, []);

      const invalidProductHero = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeHero: { ...automaticHero, mode: 'product', productId: new mongoose.Types.ObjectId().toString() } },
      });
      assert.equal(invalidProductHero.status, 400);
      const suspendedProductHero = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeHero: { ...automaticHero, mode: 'product', productId: suspendedProductId } },
      });
      assert.equal(suspendedProductHero.status, 400);

      const customHero = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: {
          homeHero: {
            ...automaticHero,
            mode: 'custom',
            title: 'Custom storefront',
            imageUrl: '/uploads/171234-custom.webp',
          },
        },
      });
      assert.equal(customHero.status, 200, JSON.stringify(customHero.body));
      const customCatalog = await api('/api/public/catalog', '');
      assert.equal(customCatalog.body.settings.homeHero.imageUrl, '/uploads/171234-custom.webp');

      const disabledHero = await api('/api/auth/admin/settings', ownerToken, {
        method: 'PATCH',
        body: { homeHero: { ...automaticHero, enabled: false } },
      });
      assert.equal(disabledHero.status, 200);
      const disabledCatalog = await api('/api/public/catalog', '');
      assert.equal(disabledCatalog.body.settings.homeHero.enabled, false);
      assert.deepEqual(disabledCatalog.body.heroProducts, []);

      const regularAdmin = await createStaff('phase-d-homepage-admin@example.test', 'admin');
      const regularAdminToken = tokenFor(regularAdmin);
      const regularAdminImageUpload = await api('/api/admin/products/image', regularAdminToken, { method: 'POST' });
      assert.equal(regularAdminImageUpload.status, 400);
      const buyerUpdate = await api('/api/auth/admin/settings', buyerTokens[0], {
        method: 'PATCH',
        body: { homeHero: automaticHero },
      });
      assert.equal(buyerUpdate.status, 403);
    });

    await t.test('audit logs are owner-only and hidden from unauthorized callers', async () => {
      const nonOwnerAdmin = await createStaff(
        'phase-d-non-owner@gmail.com',
        'admin',
        'phase-d-google-non-owner',
      );
      const privateMarker = 'audit-test-private-marker';
      await AdminAuditLog.create({
        actor: owner._id,
        event: 'AUDIT_SECURITY_TEST',
        targetType: 'Staff',
        targetId: 'private-target-id',
        details: { marker: privateMarker },
        ipAddress: '203.0.113.42',
      });

      const anonymous = await api('/api/auth/admin/audit-logs?limit=100', '');
      const buyer = await api('/api/auth/admin/audit-logs?limit=100', buyerTokens[0]);
      const otherAdmin = await api(
        '/api/auth/admin/audit-logs?limit=100',
        tokenFor(nonOwnerAdmin),
      );

      assert.equal(anonymous.status, 401);
      assert.equal(buyer.status, 403);
      assert.equal(otherAdmin.status, 403);
      for (const denied of [anonymous, buyer, otherAdmin]) {
        assert.doesNotMatch(JSON.stringify(denied.body), new RegExp(privateMarker));
        assert.equal(denied.body.logs, undefined);
      }

      const ownerAudit = await api('/api/auth/admin/audit-logs?limit=100', ownerToken);
      assert.equal(ownerAudit.status, 200, JSON.stringify(ownerAudit.body));
      assert.ok(ownerAudit.body.logs.some((entry) => entry.event === 'AUDIT_SECURITY_TEST'));
    });

    await t.test('percentage, fixed, minimum, maximum, expiry, and explicit KES rounding', async () => {
      const capped = await createPromotion(ownerToken, {
        code: 'PCTCAP01',
        discountValue: 20,
        maxDiscountAmount: 50,
      });
      const fixed = await createPromotion(ownerToken, {
        code: 'FIXED025',
        discountType: 'fixed',
        discountValue: 25,
      });
      const minimum = await createPromotion(ownerToken, {
        code: 'MINIMUM1',
        minOrderAmount: 2_000,
      });
      const expired = await createPromotion(ownerToken, {
        code: 'EXPIRED1',
        isActive: false,
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      });
      const rounding = await createPromotion(ownerToken, {
        code: 'ROUND125',
        discountValue: 12.5,
      });
      for (const result of [capped, fixed, minimum, expired, rounding]) {
        assert.equal(result.status, 201, JSON.stringify(result.body));
      }

      const price1000 = await product(1_000, 'Promotion test item');
      const cappedPreview = await validate(buyerTokens[0], price1000, 'PCTCAP01');
      assert.equal(cappedPreview.status, 200, JSON.stringify(cappedPreview.body));
      assert.equal(cappedPreview.body.data.discountAmount, 50);
      assert.equal(cappedPreview.body.data.payableTotal, 950);

      const fixedPreview = await validate(buyerTokens[0], price1000, 'FIXED025');
      assert.equal(fixedPreview.status, 200);
      assert.equal(fixedPreview.body.data.discountAmount, 25);
      assert.equal(fixedPreview.body.data.payableTotal, 975);

      const minimumPreview = await validate(buyerTokens[0], price1000, 'MINIMUM1');
      assert.equal(minimumPreview.status, 400);
      const expiredPreview = await validate(buyerTokens[0], price1000, 'EXPIRED1');
      assert.equal(expiredPreview.status, 400);

      const price101 = await product(101, 'Fractional percentage discount item');
      const roundedPreview = await validate(buyerTokens[0], price101, 'ROUND125');
      assert.equal(roundedPreview.status, 200, JSON.stringify(roundedPreview.body));
      assert.equal(roundedPreview.body.data.discountAmount, 13);
      assert.equal(roundedPreview.body.data.payableTotal, 88);
      const roundedOrder = await checkout(buyerTokens[0], price101, 'ROUND125', 'phase-d-rounding-checkout-001');
      assert.equal(roundedOrder.status, 201, JSON.stringify(roundedOrder.body));
      assert.equal(roundedOrder.body.data[0].discountAmount, 13);
      assert.equal(
        roundedOrder.body.data[0].unitPrice - roundedOrder.body.data[0].discountAmount,
        88,
      );
    });

    await t.test('successful redemption, idempotent replay, and per-customer limit', async () => {
      const oneUse = await createPromotion(ownerToken, {
        code: 'ONEUSE01',
        discountValue: 10,
        usageLimit: 1,
        perCustomerLimit: 1,
      });
      assert.equal(oneUse.status, 201);
      const productIds = await Promise.all([
        product(300, 'One-use coupon item one'),
        product(200, 'One-use coupon item two'),
      ]);
      const requestId = 'phase-d-oneuse-checkout-001';

      const first = await checkout(buyerTokens[0], productIds, 'ONEUSE01', requestId);
      assert.equal(first.status, 201, JSON.stringify(first.body));
      assert.equal(first.body.data.length, 2);
      assert.ok(first.body.data.every((order) => order.couponCode === 'ONEUSE01'));
      assert.deepEqual(first.body.data.map((order) => order.discountAmount), [30, 20]);
      assert.equal(first.body.data.reduce((sum, order) => sum + order.discountAmount, 0), 50);

      const replay = await checkout(buyerTokens[0], productIds, 'ONEUSE01', requestId);
      assert.equal(replay.status, 200, JSON.stringify(replay.body));
      assert.equal(replay.body.replayed, true);
      assert.equal(await PromotionRedemption.countDocuments({ promotion: oneUse.body.data._id }), 1);
      assert.equal((await Promotion.findById(oneUse.body.data._id)).usedCount, 1);
      const redemption = await PromotionRedemption.findOne({ promotion: oneUse.body.data._id });
      assert.equal(redemption.discountAmount, 50);
      assert.equal(redemption.orders.length, 2);
      assert.deepEqual(
        redemption.orders.map((orderId) => orderId.toString()).sort(),
        first.body.data.map((order) => order._id).sort(),
      );

      const perCustomer = await createPromotion(ownerToken, {
        code: 'PERUSER01',
        perCustomerLimit: 1,
      });
      assert.equal(perCustomer.status, 201);
      const perCustomerProduct = await product(200, 'Per-customer coupon item');
      const perCustomerFirst = await checkout(
        buyerTokens[0], perCustomerProduct, 'PERUSER01', 'phase-d-peruser-checkout-001',
      );
      assert.equal(perCustomerFirst.status, 201, JSON.stringify(perCustomerFirst.body));
      const perCustomerSecond = await checkout(
        buyerTokens[0], perCustomerProduct, 'PERUSER01', 'phase-d-peruser-checkout-002',
      );
      assert.equal(perCustomerSecond.status, 409, JSON.stringify(perCustomerSecond.body));
      assert.equal(await PromotionRedemption.countDocuments({ promotion: perCustomer.body.data._id }), 1);
    });

    await t.test('concurrent redemption cannot exceed the global usage limit', async () => {
      const racePromotion = await createPromotion(ownerToken, {
        code: 'RACE0001',
        usageLimit: 1,
      });
      assert.equal(racePromotion.status, 201);
      const raceProducts = await Promise.all([
        product(300, 'Concurrent item one'),
        product(300, 'Concurrent item two'),
      ]);
      const results = await Promise.all([
        checkout(buyerTokens[1], raceProducts[0], 'RACE0001', 'phase-d-race-checkout-001'),
        checkout(buyerTokens[2], raceProducts[1], 'RACE0001', 'phase-d-race-checkout-002'),
      ]);
      assert.equal(results.filter((result) => result.status === 201).length, 1, JSON.stringify(results));
      assert.equal(await PromotionRedemption.countDocuments({ promotion: racePromotion.body.data._id }), 1);
      assert.equal((await Promotion.findById(racePromotion.body.data._id)).usedCount, 1);
    });

    await t.test('failed checkout transaction leaves no partial order, stock, or redemption writes', async () => {
      const rollbackPromotion = await createPromotion(ownerToken, { code: 'ROLLBACK1' });
      assert.equal(rollbackPromotion.status, 201);
      const productId = await product(400, 'Rollback coupon item');
      const requestId = 'phase-d-rollback-checkout-01';
      await Promotion.updateOne({ _id: rollbackPromotion.body.data._id }, { $set: { usedCount: 1 } });
      await PromotionRedemption.create({
        promotion: rollbackPromotion.body.data._id,
        code: 'ROLLBACK1',
        buyer: buyer1._id,
        checkoutRequestId: requestId,
        orders: [],
        subtotalAmount: 400,
        discountAmount: 40,
      });
      const stockBefore = (await mongoose.connection.db.collection('products').findOne({
        _id: new mongoose.Types.ObjectId(productId),
      })).stock;
      const movementCountBefore = await mongoose.connection.db.collection('inventorymovements')
        .countDocuments({ product: new mongoose.Types.ObjectId(productId) });

      const failed = await checkout(buyerTokens[0], productId, 'ROLLBACK1', requestId);
      assert.equal(failed.status, 503, JSON.stringify(failed.body));
      assert.equal(await mongoose.connection.db.collection('orders').countDocuments({
        buyer: buyer1._id,
        checkoutRequestId: requestId,
      }), 0);
      assert.equal((await mongoose.connection.db.collection('products').findOne({
        _id: new mongoose.Types.ObjectId(productId),
      })).stock, stockBefore);
      assert.equal(await mongoose.connection.db.collection('inventorymovements')
        .countDocuments({ product: new mongoose.Types.ObjectId(productId) }), movementCountBefore);
      assert.equal((await Promotion.findById(rollbackPromotion.body.data._id)).usedCount, 1);
      assert.equal(await PromotionRedemption.countDocuments({ promotion: rollbackPromotion.body.data._id }), 1);
    });

    await t.test('M-Pesa totals are whole-KES, fractional orders are rejected, and paid requires provider verification', async () => {
      const wholeProduct = await product(125, 'Whole-KES payment item');
      const wholeOrder = await checkout(
        buyerTokens[1], wholeProduct, '', 'phase-d-mpesa-whole-checkout-01',
      );
      assert.equal(wholeOrder.status, 201, JSON.stringify(wholeOrder.body));
      const wholeOrderId = wholeOrder.body.data[0]._id;
      const wholePaymentStart = await api(`/api/orders/${wholeOrderId}/payment`, buyerTokens[1], {
        method: 'POST',
        body: { phone: '254700000001' },
      });
      assert.equal(wholePaymentStart.status, 200, JSON.stringify(wholePaymentStart.body));
      const checkoutRequestId = wholePaymentStart.body.data.CheckoutRequestID;
      assert.equal((await Payment.findOne({ order: wholeOrderId })).amount, 125);
      assert.equal((await mongoose.connection.db.collection('orders').findOne({
        _id: new mongoose.Types.ObjectId(wholeOrderId),
      })).paymentStatus, 'pending');

      const unverifiedSuccessCallback = await api('/api/mpesa/callback', '', {
        method: 'POST',
        body: {
          Body: {
            stkCallback: {
              CheckoutRequestID: checkoutRequestId,
              ResultCode: 0,
              ResultDesc: 'Callback claims success.',
              CallbackMetadata: { Item: [{ Name: 'MpesaReceiptNumber', Value: 'TEST-UNVERIFIED' }] },
            },
          },
        },
      });
      assert.equal(unverifiedSuccessCallback.status, 200);
      assert.equal((await mongoose.connection.db.collection('orders').findOne({
        _id: new mongoose.Types.ObjectId(wholeOrderId),
      })).paymentStatus, 'pending');

      const verifiedProduct = await product(125, 'Verified payment item');
      const verifiedOrder = await checkout(
        buyerTokens[2], verifiedProduct, '', 'phase-d-mpesa-verified-checkout-01',
      );
      assert.equal(verifiedOrder.status, 201);
      const verifiedOrderId = verifiedOrder.body.data[0]._id;
      const verifiedPaymentStart = await api(`/api/orders/${verifiedOrderId}/payment`, buyerTokens[2], {
        method: 'POST',
        body: { phone: '254700000002' },
      });
      assert.equal(verifiedPaymentStart.status, 200);
      const verifiedRequestId = verifiedPaymentStart.body.data.CheckoutRequestID;
      await api('/api/mpesa/callback', '', {
        method: 'POST',
        body: {
          Body: {
            stkCallback: {
              CheckoutRequestID: verifiedRequestId,
              ResultCode: 0,
              ResultDesc: 'Callback success pending provider verification.',
              CallbackMetadata: { Item: [{ Name: 'MpesaReceiptNumber', Value: 'TEST-VERIFIED' }] },
            },
          },
        },
      });
      assert.equal((await mongoose.connection.db.collection('orders').findOne({
        _id: new mongoose.Types.ObjectId(verifiedOrderId),
      })).paymentStatus, 'paid');
      assert.equal((await Payment.findOne({ order: verifiedOrderId })).status, 'completed');

      const roundedCouponOrder = await mongoose.connection.db.collection('orders').findOne({
        checkoutRequestId: 'phase-d-rounding-checkout-001',
      });
      assert.ok(roundedCouponOrder);
      const roundedCouponPayment = await api(`/api/orders/${roundedCouponOrder._id}/payment`, buyerTokens[0], {
        method: 'POST',
        body: { phone: '254700000004' },
      });
      assert.equal(roundedCouponPayment.status, 200, JSON.stringify(roundedCouponPayment.body));
      assert.equal((await Payment.findOne({ order: roundedCouponOrder._id })).amount, 88);
      await api('/api/mpesa/callback', '', {
        method: 'POST',
        body: {
          Body: {
            stkCallback: {
              CheckoutRequestID: roundedCouponPayment.body.data.CheckoutRequestID,
              ResultCode: 0,
              ResultDesc: 'Rounded coupon payment verification.',
              CallbackMetadata: { Item: [{ Name: 'MpesaReceiptNumber', Value: 'TEST-COUPON-VERIFIED' }] },
            },
          },
        },
      });
      assert.equal((await mongoose.connection.db.collection('orders').findOne({
        _id: roundedCouponOrder._id,
      })).paymentStatus, 'paid');

      const fractionalProduct = await product(125.5, 'Fractional-KES payment item');
      const fractionalOrder = await checkout(
        buyerTokens[0], fractionalProduct, '', 'phase-d-mpesa-fractional-checkout-1',
      );
      assert.equal(fractionalOrder.status, 201);
      const beforeFractionalPayment = readJsonLines(mpesaCapturePath)
        .filter((entry) => entry.type === 'stkpush').length;
      const fractionalPayment = await api(
        `/api/orders/${fractionalOrder.body.data[0]._id}/payment`,
        buyerTokens[0],
        { method: 'POST', body: { phone: '254700000003' } },
      );
      assert.equal(fractionalPayment.status, 400);
      assert.equal((await mongoose.connection.db.collection('orders').findOne({
        _id: new mongoose.Types.ObjectId(fractionalOrder.body.data[0]._id),
      })).paymentStatus, 'unpaid');
      assert.equal(readJsonLines(mpesaCapturePath).filter((entry) => entry.type === 'stkpush').length, beforeFractionalPayment);

      const captures = readJsonLines(mpesaCapturePath);
      const sentAmounts = captures.filter((entry) => entry.type === 'stkpush').map((entry) => entry.amount);
      assert.deepEqual(sentAmounts, [125, 125, 88]);
      assert.ok(sentAmounts.every((amount) => Number.isSafeInteger(amount)));
      assert.equal(captures.filter((entry) => entry.type === 'verification').length, 3);
    });

    await t.test('online fulfillment requires confirmed payment and cannot be spoofed', async () => {
      const requestOrderStatus = (token, orderId, body) => api(`/api/orders/${orderId}/status`, token, {
        method: 'PATCH',
        body,
      });
      const updateAdminShipping = (token, orderId, body) => api(`/api/admin/orders/${orderId}/shipping`, token, {
        method: 'PATCH',
        body,
      });
      const sendCallback = (checkoutRequestId, resultCode, receipt) => api('/api/mpesa/callback', '', {
        method: 'POST',
        body: {
          Body: {
            stkCallback: {
              CheckoutRequestID: checkoutRequestId,
              ResultCode: resultCode,
              ResultDesc: resultCode === 0 ? 'Payment completed.' : 'Payment cancelled.',
              ...(receipt ? { CallbackMetadata: { Item: [{ Name: 'MpesaReceiptNumber', Value: receipt }] } } : {}),
            },
          },
        },
      });
      const findOrder = (orderId) => mongoose.connection.db.collection('orders').findOne({
        _id: new mongoose.Types.ObjectId(orderId),
      });
      const setPaymentStatus = (orderId, paymentStatus) => (
        mongoose.connection.db.collection('orders').updateOne(
          { _id: new mongoose.Types.ObjectId(orderId) },
          { $set: { paymentStatus } },
        )
      );
      const makeOrder = async (buyerToken, price, suffix) => {
        const productId = await product(price, `Fulfillment ${suffix}`);
        const result = await checkout(buyerToken, productId, '', `fulfillment-${suffix}`);
        assert.equal(result.status, 201, JSON.stringify(result.body));
        return result.body.data[0]._id;
      };

      const unpaidOrderId = await makeOrder(buyerTokens[0], 125, 'unpaid');
      assert.equal((await findOrder(unpaidOrderId)).paymentStatus, 'unpaid');
      assert.equal((await requestOrderStatus(sellerToken, unpaidOrderId, {
        status: 'shipped',
        paymentStatus: 'paid',
      })).status, 409);
      assert.equal((await requestOrderStatus(sellerToken, unpaidOrderId, {
        status: 'delivered',
      })).status, 409);
      assert.equal((await requestOrderStatus(ownerToken, unpaidOrderId, {
        status: 'processing',
        paymentStatus: 'paid',
      })).status, 409);
      assert.equal((await updateAdminShipping(ownerToken, unpaidOrderId, {
        status: 'dispatched',
        trackingNumber: 'UNPAID-TRACK-1',
        paymentStatus: 'paid',
      })).status, 409);
      assert.equal((await requestOrderStatus(buyerTokens[0], unpaidOrderId, {
        status: 'delivered',
        paymentStatus: 'paid',
      })).status, 403);
      assert.equal((await findOrder(unpaidOrderId)).paymentStatus, 'unpaid');
      assert.equal((await findOrder(unpaidOrderId)).status, 'pending');

      const sellerShippingDenied = await updateAdminShipping(sellerToken, unpaidOrderId, {
        status: 'dispatched',
        trackingNumber: 'UNPAID-TRACK-2',
      });
      const buyerShippingDenied = await updateAdminShipping(buyerTokens[0], unpaidOrderId, {
        status: 'dispatched',
        trackingNumber: 'UNPAID-TRACK-3',
      });
      const nonOwner = await createStaff(
        'phase-d-shipping-non-owner@gmail.com',
        'admin',
        'phase-d-shipping-non-owner-google',
      );
      const nonOwnerShippingDenied = await updateAdminShipping(
        tokenFor(nonOwner),
        unpaidOrderId,
        { status: 'dispatched', trackingNumber: 'UNPAID-TRACK-4' },
      );
      assert.equal(sellerShippingDenied.status, 403);
      assert.equal(buyerShippingDenied.status, 403);
      assert.equal(nonOwnerShippingDenied.status, 403);

      await setPaymentStatus(unpaidOrderId, 'pending');
      assert.equal((await findOrder(unpaidOrderId)).paymentStatus, 'pending');
      assert.equal((await requestOrderStatus(sellerToken, unpaidOrderId, { status: 'shipped' })).status, 409);
      assert.equal((await updateAdminShipping(ownerToken, unpaidOrderId, {
        status: 'dispatched',
        trackingNumber: 'PENDING-TRACK-1',
      })).status, 409);

      const failedOrderId = await makeOrder(buyerTokens[1], 125, 'failed');
      const failedCheckoutRequestId = `FULFILL-FAILED-${process.pid}`;
      const pendingPayment = await Payment.create({
        phoneNumber: '254700000012',
        amount: 125,
        order: new mongoose.Types.ObjectId(failedOrderId),
        user: buyer2._id,
        status: 'pending',
        checkoutRequestId: failedCheckoutRequestId,
      });
      await mongoose.connection.db.collection('orders').updateOne(
        { _id: new mongoose.Types.ObjectId(failedOrderId) },
        { $set: { paymentStatus: 'pending', payment: pendingPayment._id } },
      );
      await sendCallback(failedCheckoutRequestId, 1032);
      assert.equal((await findOrder(failedOrderId)).paymentStatus, 'failed');
      assert.equal((await Payment.findById(pendingPayment._id)).status, 'failed');
      assert.equal((await requestOrderStatus(sellerToken, failedOrderId, { status: 'shipped' })).status, 409);
      assert.equal((await updateAdminShipping(ownerToken, failedOrderId, {
        status: 'dispatched',
        trackingNumber: 'FAILED-TRACK-1',
      })).status, 409);

      const paidOrderId = await makeOrder(buyerTokens[2], 125, 'paid');
      await setPaymentStatus(paidOrderId, 'paid');
      assert.equal((await findOrder(paidOrderId)).paymentStatus, 'paid');
      assert.equal((await requestOrderStatus(sellerToken, paidOrderId, { status: 'shipped' })).status, 200);
      assert.equal((await requestOrderStatus(sellerToken, paidOrderId, { status: 'delivered' })).status, 200);
      assert.equal((await findOrder(paidOrderId)).status, 'delivered');

      const adminPaidOrderId = await makeOrder(buyerTokens[0], 125, 'admin-paid');
      await setPaymentStatus(adminPaidOrderId, 'paid');
      const dispatched = await updateAdminShipping(ownerToken, adminPaidOrderId, {
        status: 'dispatched',
        trackingNumber: 'PAID-TRACK-1',
      });
      assert.equal(dispatched.status, 200, JSON.stringify(dispatched.body));
      const delivered = await updateAdminShipping(ownerToken, adminPaidOrderId, {
        status: 'delivered',
      });
      assert.equal(delivered.status, 200, JSON.stringify(delivered.body));
      assert.equal((await findOrder(adminPaidOrderId)).status, 'delivered');
    });

    await t.test('coupon discounts that leave fractional-KES payable totals are rejected', async () => {
      const fractionalDiscount = await createPromotion(ownerToken, {
        code: 'FRACDISC1',
        discountValue: 12.5,
      });
      assert.equal(fractionalDiscount.status, 201);
      const fractionalPayableProduct = await product(101.5, 'Fractional payable coupon item');
      const result = await validate(buyerTokens[0], fractionalPayableProduct, 'FRACDISC1');
      assert.equal(result.status, 400);
      assert.match(result.body.message, /whole-KES/);
    });

    await t.test('replica set and database are isolated', async () => {
      const hello = await mongoose.connection.db.admin().command({ hello: 1 });
      assert.equal(hello.setName, replicaSetName);
      assert.equal(hello.isWritablePrimary, true);
      assert.match(mongoose.connection.name, /^huduma_test_phase_d_/);
      assert.match(mongoUriFromConnection(mongoose.connection), /replicaSet=phaseD_/);
    });
  } catch (error) {
    const mongoLog = fs.existsSync(mongoLogPath)
      ? fs.readFileSync(mongoLogPath, 'utf8').slice(-8_000)
      : '';
    throw new Error(`${error.stack || error}\nAPI process output:\n${serverOutput}\nDisposable mongod log:\n${mongoLog}`);
  } finally {
    if (serverProcess) await stopChild(serverProcess);
    if (mongooseConnected) await mongoose.disconnect();
    if (mongoClient) await mongoClient.close().catch(() => {});
    if (mongoProcess) await stopChild(mongoProcess);
    for (const uploadedFilePath of uploadedFilePaths) {
      if (fs.existsSync(uploadedFilePath)) fs.unlinkSync(uploadedFilePath);
    }
    if (fs.existsSync(temporaryDirectory)) {
      fs.rmSync(temporaryDirectory, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 500,
      });
    }
    if (fs.existsSync(temporaryDirectory)) {
      throw new Error('Disposable promotions integration data was not cleaned up.');
    }
  }
});

function mongoUriFromConnection(connection) {
  const replicaSet = connection.client?.options?.replicaSet;
  return `mongodb://test/${connection.name}?replicaSet=${replicaSet || ''}`;
}
