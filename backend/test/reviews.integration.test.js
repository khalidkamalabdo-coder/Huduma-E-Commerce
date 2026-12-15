const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { MongoClient } = require('mongodb');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Staff = require('../models/Staff');
const ProductReview = require('../models/ProductReview');

const backendDirectory = path.resolve(__dirname, '..');
const mongodPath = process.env.REVIEW_TEST_MONGOD_PATH || process.env.PROMOTION_TEST_MONGOD_PATH;
const jwtSecret = 'reviews-integration-test-only-secret';
const replicaSetName = `reviews_${process.pid}`;
const ownerEmail = 'reviews-owner@gmail.com';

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

test('review permissions, purchase eligibility, moderation, and rating synchronization', {
  skip: !mongodPath || !fs.existsSync(mongodPath)
    ? 'Set REVIEW_TEST_MONGOD_PATH or PROMOTION_TEST_MONGOD_PATH to a MongoDB server executable for disposable replica-set tests.'
    : false,
  timeout: 120_000,
}, async (t) => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'huduma-reviews-'));
  const databasePath = path.join(temporaryDirectory, 'mongo-data');
  const mongoLogPath = path.join(temporaryDirectory, 'mongod.log');
  const serverLogPath = path.join(temporaryDirectory, 'server.log');
  fs.mkdirSync(databasePath);

  let mongoProcess;
  let serverProcess;
  let mongooseConnected = false;
  let serverOutput = '';

  try {
    const mongoPort = await availablePort();
    const apiPort = await availablePort();
    const mongoUri = `mongodb://127.0.0.1:${mongoPort}/huduma_test_reviews_${process.pid}?replicaSet=${replicaSetName}`;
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
    await mongoose.connection.dropDatabase();
    await Promise.all([Staff.init(), ProductReview.init()]);

    serverProcess = spawn(process.execPath, ['server.js'], {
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
        ADMIN_EMAIL: ownerEmail,
        FRONTEND_URL: 'http://127.0.0.1:5173',
        GOOGLE_CLIENT_ID: 'reviews-test-client-id',
        GOOGLE_CLIENT_SECRET: 'reviews-test-client-secret',
        MPESA_ENVIRONMENT: 'sandbox',
        MPESA_SHORTCODE: '123456',
        MPESA_PASSKEY: 'reviews-fake-passkey',
        MPESA_CALLBACK_URL: 'https://example.invalid/api/mpesa/callback',
        MPESA_CONSUMER_KEY: 'reviews-fake-consumer-key',
        MPESA_CONSUMER_SECRET: 'reviews-fake-consumer-secret',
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

    await waitUntil('API server and isolated database connection', async () => {
      const response = await fetch(apiBase);
      const body = await response.json();
      if (!response.ok || body.database !== 'connected') {
        throw new Error(`API health responded with HTTP ${response.status}: ${JSON.stringify(body)}`);
      }
      return true;
    }, serverProcess, 45_000);

    const makeStaff = (email, role, fields = {}) => Staff.create({
      email,
      role,
      name: role,
      isVerified: true,
      ...fields,
    });
    const owner = await makeStaff(ownerEmail, 'admin', { googleId: 'reviews-owner-google-id' });
    const nonOwnerAdmin = await makeStaff('reviews-other-admin@gmail.com', 'admin', {
      googleId: 'reviews-other-admin-google-id',
    });
    const seller = await makeStaff('reviews-seller@example.test', 'seller');
    const buyers = await Promise.all([
      makeStaff('reviews-buyer1@example.test', 'buyer'),
      makeStaff('reviews-buyer2@example.test', 'buyer'),
      makeStaff('reviews-buyer3@example.test', 'buyer'),
    ]);

    const tokenFor = (user) => jwt.sign({
      id: user._id.toString(),
      authProvider: 'google',
      tokenVersion: 0,
    }, jwtSecret, { expiresIn: '1h' });
    const tokens = {
      owner: tokenFor(owner),
      nonOwnerAdmin: tokenFor(nonOwnerAdmin),
      seller: tokenFor(seller),
      buyers: buyers.map(tokenFor),
    };
    const api = async (route, token, { method = 'GET', body } = {}) => {
      const response = await fetch(`${apiBase}${route}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return {
        status: response.status,
        body: await response.json().catch(() => ({})),
      };
    };

    const productId = new mongoose.Types.ObjectId();
    const now = new Date();
    await mongoose.connection.db.collection('products').insertOne({
      _id: productId,
      name: 'Review integration product',
      description: 'Disposable review integration listing',
      price: 250,
      discountPrice: null,
      brand: '',
      sku: '',
      tags: [],
      sizes: [],
      colors: [],
      listingType: 'goods',
      category: 'Integration tests',
      image: '',
      stock: 20,
      variants: [],
      isActive: true,
      featured: false,
      publicationStatus: 'published',
      visibility: 'public',
      seller: seller._id,
      ratingAverage: 4.99,
      ratingCount: 99,
      createdAt: now,
      updatedAt: now,
      __v: 0,
    });

    const deliverOrder = async (
      buyer,
      suffix,
      paymentStatus = 'paid',
      status = 'delivered',
      orderProduct = productId,
    ) => {
      const orderId = new mongoose.Types.ObjectId();
      await mongoose.connection.db.collection('orders').insertOne({
        _id: orderId,
        buyer: buyer._id,
        seller: seller._id,
        product: orderProduct,
        productName: 'Review integration product',
        quantity: 1,
        unitPrice: 250,
        status,
        paymentStatus,
        deliveredAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        checkoutRequestId: `reviews-${process.pid}-${suffix}`,
        checkoutLineNumber: 0,
        __v: 0,
      });
      return orderId;
    };
    const submitReview = (token, rating, content) => api(
      `/api/products/${productId}/reviews`,
      token,
      { method: 'POST', body: { rating, title: `Rating ${rating}`, content } },
    );
    const moderate = (token, reviewId, action) => api(
      `/api/admin/reviews/${reviewId}/moderate`,
      token,
      { method: 'PATCH', body: { action, note: `Integration test ${action}` } },
    );
    const productFromCatalog = async () => {
      const response = await api('/api/public/catalog');
      assert.equal(response.status, 200, JSON.stringify(response.body));
      const product = response.body.data.find((item) => item._id === productId.toString());
      assert.ok(product, 'expected the product to be present in the public catalog');
      return product;
    };
    const assertProductRating = async (average, count) => {
      const stored = await mongoose.connection.db.collection('products').findOne({ _id: productId });
      assert.equal(stored.ratingAverage, average);
      assert.equal(stored.ratingCount, count);
      const catalogProduct = await productFromCatalog();
      assert.equal(catalogProduct.ratingAverage, average);
      assert.equal(catalogProduct.ratingCount, count);
    };

    await t.test('anonymous, seller, and non-owner moderation requests are denied', async () => {
      assert.equal(
        (await api(`/api/products/${productId}/review-eligibility`, '')).status,
        401,
      );
      assert.equal((await submitReview('', 5, 'Anonymous review')).status, 401);
      assert.equal((await moderate('', new mongoose.Types.ObjectId(), 'approve')).status, 401);

      assert.equal(
        (await api(`/api/products/${productId}/review-eligibility`, tokens.seller)).status,
        403,
      );
      assert.equal((await submitReview(tokens.seller, 5, 'Seller review')).status, 403);
      assert.equal(
        (await api('/api/admin/reviews', tokens.nonOwnerAdmin)).status,
        403,
      );
      assert.equal(
        (await moderate(tokens.nonOwnerAdmin, new mongoose.Types.ObjectId(), 'approve')).status,
        403,
      );
    });

    await t.test('only delivered, paid buyers are eligible, and submissions start pending', async () => {
      const buyer2 = tokens.buyers[1];
      const ineligible = await api(
        `/api/products/${productId}/review-eligibility`,
        buyer2,
      );
      assert.equal(ineligible.status, 200);
      assert.equal(ineligible.body.eligible, false);
      assert.equal(ineligible.body.alreadyReviewed, false);
      assert.equal((await submitReview(buyer2, 3, 'No delivered order yet')).status, 403);

      const invalidEligibility = await api('/api/products/not-an-id/review-eligibility', tokens.buyers[0]);
      assert.equal(invalidEligibility.status, 400);
      const invalidSubmission = await api('/api/products/not-an-id/reviews', tokens.buyers[0], {
        method: 'POST',
        body: { rating: 5, content: 'Invalid product reference' },
      });
      assert.equal(invalidSubmission.status, 400);

      await deliverOrder(buyers[1], 'buyer2-foreign-order');
      await deliverOrder(
        buyers[0],
        'buyer1-other-product',
        'paid',
        'delivered',
        new mongoose.Types.ObjectId(),
      );
      await deliverOrder(buyers[0], 'buyer1-cancelled-order', 'paid', 'cancelled');
      const noQualifyingOrder = await api(
        `/api/products/${productId}/review-eligibility`,
        tokens.buyers[0],
      );
      assert.equal(noQualifyingOrder.body.eligible, false);
      assert.equal((await submitReview(tokens.buyers[0], 5, 'Order for another buyer or product')).status, 403);

      const orderId = await deliverOrder(buyers[0], 'buyer1', 'unpaid');
      const unpaidEligibility = await api(
        `/api/products/${productId}/review-eligibility`,
        tokens.buyers[0],
      );
      assert.equal(unpaidEligibility.status, 200);
      assert.equal(unpaidEligibility.body.eligible, false);
      assert.equal(unpaidEligibility.body.orderId, null);
      assert.equal((await submitReview(tokens.buyers[0], 5, 'Unpaid delivered order')).status, 403);

      await mongoose.connection.db.collection('orders').updateOne(
        { _id: orderId },
        { $set: { paymentStatus: 'paid' } },
      );
      const eligibility = await api(
        `/api/products/${productId}/review-eligibility`,
        tokens.buyers[0],
      );
      assert.equal(eligibility.status, 200);
      assert.equal(eligibility.body.eligible, true);
      assert.equal(eligibility.body.orderId, orderId.toString());

      const created = await submitReview(tokens.buyers[0], 5, 'Excellent product and delivery.');
      assert.equal(created.status, 201, JSON.stringify(created.body));
      assert.equal(created.body.data.status, 'pending');
      assert.equal(created.body.data.verifiedPurchase, true);
      assert.equal(created.body.data.order, orderId.toString());
      assert.equal(created.body.data.rating, 5);
      assert.equal((await ProductReview.findById(created.body.data._id)).status, 'pending');

      const duplicate = await submitReview(tokens.buyers[0], 4, 'Second review attempt.');
      assert.equal(duplicate.status, 409);
      assert.equal(await ProductReview.countDocuments({ product: productId }), 1);
      assert.equal((await moderate(tokens.buyers[1], created.body.data._id, 'approve')).status, 403);

      const anonymousReviews = await api(`/api/products/${productId}/reviews`, '');
      assert.equal(anonymousReviews.status, 200);
      assert.equal(anonymousReviews.body.data.length, 0);
      assert.deepEqual(anonymousReviews.body.summary, { ratingAverage: 0, ratingCount: 0 });
      await assertProductRating(0, 0);

      const approved = await moderate(tokens.owner, created.body.data._id, 'approve');
      assert.equal(approved.status, 200, JSON.stringify(approved.body));
      assert.equal(approved.body.data.status, 'approved');
      await assertProductRating(5, 1);
      const publicReviews = await api(`/api/products/${productId}/reviews`, '');
      assert.equal(publicReviews.status, 200);
      assert.equal(publicReviews.body.data.length, 1);
      assert.deepEqual(publicReviews.body.summary, { ratingAverage: 5, ratingCount: 1 });
    });

    await t.test('approve, reject, and delete keep rating summaries synchronized', async () => {
      await deliverOrder(buyers[1], 'buyer2');
      const buyer2Review = await submitReview(tokens.buyers[1], 3, 'A useful but mixed product.');
      assert.equal(buyer2Review.status, 201, JSON.stringify(buyer2Review.body));
      const approved = await moderate(tokens.owner, buyer2Review.body.data._id, 'approve');
      assert.equal(approved.status, 200, JSON.stringify(approved.body));
      assert.equal(approved.body.data.status, 'approved');
      await assertProductRating(4, 2);

      await deliverOrder(buyers[2], 'buyer3');
      const buyer3Review = await submitReview(tokens.buyers[2], 1, 'This review should be rejected.');
      assert.equal(buyer3Review.status, 201, JSON.stringify(buyer3Review.body));
      const rejected = await moderate(tokens.owner, buyer3Review.body.data._id, 'reject');
      assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
      assert.equal(rejected.body.data.status, 'rejected');
      await assertProductRating(4, 2);

      const deletion = await moderate(tokens.owner, buyer2Review.body.data._id, 'delete');
      assert.equal(deletion.status, 200, JSON.stringify(deletion.body));
      assert.equal(await ProductReview.findById(buyer2Review.body.data._id), null);
      await assertProductRating(5, 1);

      const visibleReviews = await api(`/api/products/${productId}/reviews`, '');
      assert.equal(visibleReviews.status, 200);
      assert.equal(visibleReviews.body.data.length, 1);
      assert.equal(visibleReviews.body.data[0].status, 'approved');
      assert.deepEqual(visibleReviews.body.summary, { ratingAverage: 5, ratingCount: 1 });
    });
  } catch (error) {
    const mongoLog = fs.existsSync(mongoLogPath)
      ? fs.readFileSync(mongoLogPath, 'utf8').slice(-8_000)
      : '';
    throw new Error(
      `${error.stack || error}\nAPI process output:\n${serverOutput}\nDisposable mongod log:\n${mongoLog}`,
    );
  } finally {
    if (serverProcess) await stopChild(serverProcess);
    if (mongooseConnected) await mongoose.disconnect();
    if (mongoProcess) await stopChild(mongoProcess);
    if (fs.existsSync(temporaryDirectory)) {
      fs.rmSync(temporaryDirectory, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 500,
      });
    }
    if (fs.existsSync(temporaryDirectory)) {
      throw new Error('Disposable reviews integration data was not cleaned up.');
    }
  }
});
