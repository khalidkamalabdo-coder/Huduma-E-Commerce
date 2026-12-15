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
const AdminAuditLog = require('../models/AdminAuditLog');
const MarketplaceCategory = require('../models/MarketplaceCategory');
const SellerApplication = require('../models/SellerApplication');
const Staff = require('../models/Staff');

const backendDirectory = path.resolve(__dirname, '..');
const mongodPath = process.env.PROMOTION_TEST_MONGOD_PATH || process.env.REVIEW_TEST_MONGOD_PATH;
const jwtSecret = 'seller-products-integration-test-only-secret';
const replicaSetName = `sellerProducts_${process.pid}`;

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

test('seller application approval unlocks owned listings that buyers can purchase', {
  skip: !mongodPath || !fs.existsSync(mongodPath)
    ? 'Set PROMOTION_TEST_MONGOD_PATH or REVIEW_TEST_MONGOD_PATH to a MongoDB server executable for disposable replica-set tests.'
    : false,
  timeout: 240_000,
}, async () => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'huduma-seller-products-'));
  const databasePath = path.join(temporaryDirectory, 'mongo-data');
  const mongoLogPath = path.join(temporaryDirectory, 'mongod.log');
  const serverLogPath = path.join(temporaryDirectory, 'server.log');
  const uploadedFilePaths = [];
  fs.mkdirSync(databasePath);

  let mongoProcess;
  let serverProcess;
  let mongooseConnected = false;
  let serverOutput = '';

  try {
    const mongoPort = await availablePort();
    const apiPort = await availablePort();
    const mongoUri = `mongodb://127.0.0.1:${mongoPort}/huduma_test_seller_products_${process.pid}?replicaSet=${replicaSetName}`;
    const directMongoUri = `mongodb://127.0.0.1:${mongoPort}/admin?directConnection=true`;
    const apiBase = `http://127.0.0.1:${apiPort}`;

    mongoProcess = spawn(mongodPath, [
      '--replSet', replicaSetName,
      '--setParameter', 'enableTestCommands=1',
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
        const connection = await client.connect();
        const hello = await connection.db('admin').command({ hello: 1 });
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
    assert.match(mongoose.connection.name, /^huduma_test_seller_products_/);
    await mongoose.connection.dropDatabase();
    await Promise.all([Staff.init(), SellerApplication.init(), MarketplaceCategory.init()]);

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
        ADMIN_EMAIL: 'seller-products-owner@gmail.com',
        FRONTEND_URL: 'http://127.0.0.1:5173',
        GOOGLE_CLIENT_ID: 'seller-products-test-client-id',
        GOOGLE_CLIENT_SECRET: 'seller-products-test-client-secret',
        MPESA_ENVIRONMENT: 'sandbox',
        MPESA_SHORTCODE: '123456',
        MPESA_PASSKEY: 'seller-products-fake-passkey',
        MPESA_CALLBACK_URL: 'https://example.invalid/api/mpesa/callback',
        MPESA_CONSUMER_KEY: 'seller-products-fake-consumer-key',
        MPESA_CONSUMER_SECRET: 'seller-products-fake-consumer-secret',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverProcess.once('error', (error) => {
      serverOutput += `API process error: ${error.message}\n`;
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

    const seller = await Staff.create({
      email: 'products-seller@example.test',
      role: 'buyer',
      name: 'Huduma Seller',
      isVerified: true,
    });
    const otherSeller = await Staff.create({
      email: 'products-other-seller@example.test',
      role: 'seller',
      name: 'Other Seller',
      isVerified: true,
    });
    const buyer = await Staff.create({
      email: 'products-buyer@example.test',
      role: 'buyer',
      name: 'Marketplace Buyer',
      isVerified: true,
    });
    const rejectedApplicant = await Staff.create({
      email: 'products-rejected-seller@example.test',
      role: 'buyer',
      name: 'Rejected Applicant',
      isVerified: true,
    });
    const admin = await Staff.create({
      email: 'products-admin@example.test',
      role: 'admin',
      name: 'Test Marketplace Admin',
      isVerified: true,
    });
    await SellerApplication.create({
      applicant: otherSeller._id,
      sellerType: 'business',
      status: 'approved',
    });
    await MarketplaceCategory.create({ name: 'Seller Test Goods', visible: true });

    const tokenFor = (user) => jwt.sign({
      id: user._id.toString(),
      authProvider: 'google',
      tokenVersion: user.tokenVersion || 0,
    }, jwtSecret, { expiresIn: '1h' });
    const tokens = {
      seller: tokenFor(seller),
      otherSeller: tokenFor(otherSeller),
      buyer: tokenFor(buyer),
      rejectedApplicant: tokenFor(rejectedApplicant),
      admin: tokenFor(admin),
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
      return { status: response.status, body: await response.json().catch(() => ({})) };
    };
    const listing = (overrides = {}) => ({
      name: 'Handmade market basket',
      price: 850,
      description: 'A sturdy handwoven basket made by local artisans.',
      category: 'Seller Test Goods',
      stock: 5,
      ...overrides,
    });

    const applicationDetails = {
      sellerType: 'business',
      businessName: 'Huduma Test Goods',
      businessEmail: 'products-seller@example.test',
      businessPhone: '+254700000101',
      businessType: 'Retail',
      location: 'Nairobi',
      representativeName: 'Huduma Seller',
      representativePhone: '+254700000101',
      experience: 'Local product testing application.',
    };
    const missingApplication = await api('/api/auth/seller/application', tokens.seller);
    assert.equal(missingApplication.status, 200);
    assert.equal(missingApplication.body.data, null);

    const savedApplication = await api('/api/auth/seller/application', tokens.seller, {
      method: 'PUT',
      body: applicationDetails,
    });
    assert.equal(savedApplication.status, 200, JSON.stringify(savedApplication.body));
    const submittedApplication = await api('/api/auth/seller/application/submit', tokens.seller, {
      method: 'POST',
      body: {},
    });
    assert.equal(submittedApplication.status, 200, JSON.stringify(submittedApplication.body));
    assert.equal(submittedApplication.body.data.status, 'pending');
    assert.ok(submittedApplication.body.data.submittedAt);

    const pendingProduct = await api('/api/products', tokens.seller, {
      method: 'POST',
      body: listing(),
    });
    assert.equal(pendingProduct.status, 403);
    const pendingStatusRefresh = await api('/api/auth/seller/application', tokens.seller);
    assert.equal(pendingStatusRefresh.body.data.status, 'pending');

    const selfApproval = await api(
      `/api/auth/admin/seller-applications/${submittedApplication.body.data._id}/review`,
      tokens.seller,
      { method: 'PATCH', body: { status: 'approved' } },
    );
    assert.equal(selfApproval.status, 403);

    const rejectedDraft = await api('/api/auth/seller/application', tokens.rejectedApplicant, {
      method: 'PUT',
      body: { ...applicationDetails, businessName: 'Rejected Test Goods' },
    });
    assert.equal(rejectedDraft.status, 200, JSON.stringify(rejectedDraft.body));
    const rejectedSubmission = await api('/api/auth/seller/application/submit', tokens.rejectedApplicant, {
      method: 'POST',
      body: {},
    });
    assert.equal(rejectedSubmission.status, 200, JSON.stringify(rejectedSubmission.body));
    const rejection = await api(
      `/api/auth/admin/seller-applications/${rejectedSubmission.body.data._id}/review`,
      tokens.admin,
      { method: 'PATCH', body: { status: 'rejected', reviewNote: 'Please provide updated business documents.' } },
    );
    assert.equal(rejection.status, 200, JSON.stringify(rejection.body));
    const rejectedRefresh = await api('/api/auth/seller/application', tokens.rejectedApplicant);
    assert.equal(rejectedRefresh.body.data.status, 'rejected');
    assert.equal(rejectedRefresh.body.data.reviewNote, 'Please provide updated business documents.');
    assert.equal((await Staff.findById(rejectedApplicant._id)).role, 'buyer');
    const rejectedProduct = await api('/api/products', tokens.rejectedApplicant, {
      method: 'POST',
      body: listing(),
    });
    assert.equal(rejectedProduct.status, 403);

    const approvalRoute = `/api/auth/admin/seller-applications/${submittedApplication.body.data._id}/review`;
    const duplicateApprovals = await Promise.all([1, 2].map(() => api(
      approvalRoute,
      tokens.admin,
      { method: 'PATCH', body: { status: 'approved', reviewNote: 'Approved in isolated test.' } },
    )));
    assert.deepEqual(duplicateApprovals.map((result) => result.status), [200, 200]);
    assert.deepEqual(duplicateApprovals.map((result) => result.body.replayed).sort(), [false, true]);
    const approval = duplicateApprovals.find((result) => !result.body.replayed);
    assert.ok(approval);
    assert.equal(approval.status, 200, JSON.stringify(approval.body));
    const approvedApplication = await SellerApplication.findById(submittedApplication.body.data._id).lean();
    const approvedSeller = await Staff.findById(seller._id);
    assert.equal(approvedApplication.status, 'approved');
    assert.equal(approvedApplication.reviewNote, 'Approved in isolated test.');
    assert.equal(approvedSeller.role, 'seller');
    assert.equal(approvedSeller.tokenVersion, 0);
    assert.equal(await AdminAuditLog.countDocuments({
      event: 'SELLER_APPLICATION_REVIEWED',
      targetId: submittedApplication.body.data._id,
    }), 1);
    const repeatedApproval = await api(approvalRoute, tokens.admin, {
      method: 'PATCH',
      body: { status: 'approved', reviewNote: 'Duplicate request.' },
    });
    assert.equal(repeatedApproval.status, 200);
    assert.equal(repeatedApproval.body.replayed, true);
    assert.equal((await Staff.findById(seller._id)).tokenVersion, 0);
    const approvedStatusRefresh = await api('/api/auth/seller/application', tokens.seller);
    assert.equal(approvedStatusRefresh.status, 200);
    assert.equal(approvedStatusRefresh.body.data.status, 'approved');
    const approvedSellerBuyerAccess = await api('/api/buyer/wishlist', tokens.seller);
    assert.equal(approvedSellerBuyerAccess.status, 200, JSON.stringify(approvedSellerBuyerAccess.body));
    const buyerWorkspaceOrders = await api('/api/orders?workspace=buyer', tokens.seller);
    assert.equal(buyerWorkspaceOrders.status, 200);

    const imageForm = new FormData();
    imageForm.append('image', new Blob([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ], { type: 'image/png' }), 'seller-product.png');
    const imageResponse = await fetch(`${apiBase}/api/products/image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.seller}` },
      body: imageForm,
    });
    const imageBody = await imageResponse.json();
    assert.equal(imageResponse.status, 201, JSON.stringify(imageBody));
    const uploadedFilename = decodeURIComponent(imageBody.image.split('/').pop());
    uploadedFilePaths.push(path.join(backendDirectory, 'uploads', uploadedFilename));

    const published = await api('/api/products', tokens.seller, {
      method: 'POST',
      body: listing({
        seller: otherSeller._id.toString(),
        featured: true,
        image: imageBody.image,
      }),
    });
    assert.equal(published.status, 201, JSON.stringify(published.body));
    assert.equal(String(published.body.data.seller), seller._id.toString());
    assert.equal(published.body.data.featured, false);
    assert.equal(published.body.data.image, imageBody.image);

    const draft = await api('/api/products', tokens.seller, {
      method: 'POST',
      body: listing({ name: 'Unpublished draft', publicationStatus: 'draft' }),
    });
    assert.equal(draft.status, 201, JSON.stringify(draft.body));

    const invalid = await api('/api/products', tokens.seller, {
      method: 'POST',
      body: listing({ name: '', price: -1 }),
    });
    assert.equal(invalid.status, 400);
    const invalidCategory = await api('/api/products', tokens.seller, {
      method: 'POST',
      body: listing({ category: 'Unmanaged Category' }),
    });
    assert.equal(invalidCategory.status, 400);

    const ownProducts = await api('/api/auth/products/manage', tokens.seller);
    assert.equal(ownProducts.status, 200);
    assert.deepEqual(
      ownProducts.body.data.map((item) => item._id).sort(),
      [published.body.data._id, draft.body.data._id].sort(),
    );

    const updateOther = await api(`/api/products/${published.body.data._id}`, tokens.otherSeller, {
      method: 'PATCH',
      body: { price: 1 },
    });
    assert.equal(updateOther.status, 403);
    const deleteOther = await api(`/api/products/${published.body.data._id}`, tokens.otherSeller, {
      method: 'DELETE',
    });
    assert.equal(deleteOther.status, 403);
    const buyerManage = await api('/api/auth/products/manage', tokens.buyer);
    assert.equal(buyerManage.status, 403);
    const buyerCreate = await api('/api/products', tokens.buyer, {
      method: 'POST',
      body: listing(),
    });
    assert.equal(buyerCreate.status, 403);

    const updated = await api(`/api/products/${published.body.data._id}`, tokens.seller, {
      method: 'PATCH',
      body: { price: 900 },
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.data.price, 900);

    const catalog = await api('/api/public/catalog');
    assert.equal(catalog.status, 200);
    const marketplaceListing = catalog.body.data.find((item) => item._id === published.body.data._id);
    assert.ok(marketplaceListing, 'published seller listing should be in the public catalog');
    assert.equal(marketplaceListing.seller.name, 'Huduma Seller');
    assert.equal(catalog.body.data.some((item) => item._id === draft.body.data._id), false);

    const buyerProducts = await api('/api/products?limit=100', tokens.buyer);
    assert.equal(buyerProducts.body.data.some((item) => item._id === draft.body.data._id), false);

    const order = await api('/api/orders', tokens.buyer, {
      method: 'POST',
      body: {
        productId: published.body.data._id,
        quantity: 2,
        requestId: `seller-product-checkout-${process.pid}`,
      },
    });
    assert.equal(order.status, 201, JSON.stringify(order.body));
    assert.equal(order.body.data.seller, seller._id.toString());
    const updatedListing = await api('/api/products?limit=100', tokens.buyer);
    const orderedProduct = updatedListing.body.data.find((item) => item._id === published.body.data._id);
    assert.equal(orderedProduct.stock, 3);

    const unavailable = await api(`/api/products/${published.body.data._id}`, tokens.seller, {
      method: 'PATCH',
      body: { isActive: false },
    });
    assert.equal(unavailable.status, 200);
    const hiddenFromCatalog = await api('/api/public/catalog');
    assert.equal(hiddenFromCatalog.body.data.some((item) => item._id === published.body.data._id), false);

    const removable = await api('/api/products', tokens.seller, {
      method: 'POST',
      body: listing({ name: 'Unused product', stock: 0 }),
    });
    assert.equal(removable.status, 201, JSON.stringify(removable.body));
    const deleteOwn = await api(`/api/products/${removable.body.data._id}`, tokens.seller, {
      method: 'DELETE',
    });
    assert.equal(deleteOwn.status, 200);

    const suspension = await api(approvalRoute, tokens.admin, {
      method: 'PATCH',
      body: { status: 'suspended', reviewNote: 'Seller access paused for testing.' },
    });
    assert.equal(suspension.status, 200, JSON.stringify(suspension.body));
    assert.equal((await SellerApplication.findById(submittedApplication.body.data._id)).status, 'suspended');
    assert.equal((await Staff.findById(seller._id)).role, 'buyer');
    const suspendedAccount = await api('/api/auth/me', tokens.seller);
    assert.equal(suspendedAccount.status, 200);
    assert.equal(suspendedAccount.body.user.role, 'buyer');
    const suspendedProductCreate = await api('/api/products', tokens.seller, {
      method: 'POST',
      body: listing({ name: 'Suspended seller listing' }),
    });
    assert.equal(suspendedProductCreate.status, 403);
    const suspendedProductUpdate = await api(`/api/products/${published.body.data._id}`, tokens.seller, {
      method: 'PATCH',
      body: { price: 999 },
    });
    assert.equal(suspendedProductUpdate.status, 403);

    const reactivation = await api(approvalRoute, tokens.admin, {
      method: 'PATCH',
      body: { status: 'approved', reviewNote: 'Seller access restored.' },
    });
    assert.equal(reactivation.status, 200, JSON.stringify(reactivation.body));
    const reactivatedAccount = await api('/api/auth/me', tokens.seller);
    assert.equal(reactivatedAccount.status, 200);
    assert.equal(reactivatedAccount.body.user.role, 'seller');

    const badCheckout = await api('/api/orders', tokens.buyer, {
      method: 'POST',
      body: {
        productId: draft.body.data._id,
        quantity: 1,
        requestId: `seller-product-hidden-checkout-${process.pid}`,
      },
    });
    assert.equal(badCheckout.status, 409);

    const missingApplicationById = await api(
      `/api/auth/admin/seller-applications/${new mongoose.Types.ObjectId()}/review`,
      tokens.admin,
      { method: 'PATCH', body: { status: 'approved' } },
    );
    assert.equal(missingApplicationById.status, 404);

    const adminApplication = await SellerApplication.create({
      applicant: admin._id,
      sellerType: 'business',
      status: 'pending',
    });
    const adminSelfApproval = await api(
      `/api/auth/admin/seller-applications/${adminApplication._id}/review`,
      tokens.admin,
      { method: 'PATCH', body: { status: 'approved' } },
    );
    assert.equal(adminSelfApproval.status, 403);
    assert.equal((await SellerApplication.findById(adminApplication._id)).status, 'pending');
    assert.equal((await Staff.findById(admin._id)).role, 'admin');

    const orphanApplicantId = new mongoose.Types.ObjectId();
    const orphanApplication = await SellerApplication.create({
      applicant: orphanApplicantId,
      sellerType: 'business',
      status: 'pending',
    });
    const missingApplicant = await api(
      `/api/auth/admin/seller-applications/${orphanApplication._id}/review`,
      tokens.admin,
      { method: 'PATCH', body: { status: 'approved' } },
    );
    assert.equal(missingApplicant.status, 404);
    assert.equal((await SellerApplication.findById(orphanApplication._id)).status, 'pending');

    const roleFailureApplicant = await Staff.create({
      email: 'products-role-failure@example.test',
      role: 'buyer',
      name: 'Role Update Failure Applicant',
      isVerified: true,
    });
    const roleFailureApplication = await SellerApplication.create({
      applicant: roleFailureApplicant._id,
      sellerType: 'business',
      status: 'pending',
    });
    await mongoose.connection.db.command({
      collMod: Staff.collection.collectionName,
      validator: { role: { $ne: 'seller' } },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    try {
      const failedRoleUpdate = await api(
        `/api/auth/admin/seller-applications/${roleFailureApplication._id}/review`,
        tokens.admin,
        { method: 'PATCH', body: { status: 'approved' } },
      );
      assert.equal(failedRoleUpdate.status, 500);
      assert.match(failedRoleUpdate.body.message, /Check application status/);
      assert.equal((await SellerApplication.findById(roleFailureApplication._id)).status, 'pending');
      assert.equal((await Staff.findById(roleFailureApplicant._id)).role, 'buyer');
    } finally {
      await mongoose.connection.db.command({
        collMod: Staff.collection.collectionName,
        validator: {},
      });
    }

    const applicationFailureApplicant = await Staff.create({
      email: 'products-application-failure@example.test',
      role: 'buyer',
      name: 'Application Update Failure Applicant',
      isVerified: true,
    });
    const applicationFailure = await SellerApplication.create({
      applicant: applicationFailureApplicant._id,
      sellerType: 'business',
      status: 'pending',
    });
    await mongoose.connection.db.command({
      collMod: SellerApplication.collection.collectionName,
      validator: { status: { $ne: 'approved' } },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    try {
      const failedApplicationUpdate = await api(
        `/api/auth/admin/seller-applications/${applicationFailure._id}/review`,
        tokens.admin,
        { method: 'PATCH', body: { status: 'approved' } },
      );
      assert.equal(failedApplicationUpdate.status, 500);
      assert.match(failedApplicationUpdate.body.message, /Check application status/);
      assert.equal((await SellerApplication.findById(applicationFailure._id)).status, 'pending');
      assert.equal((await Staff.findById(applicationFailureApplicant._id)).role, 'buyer');
    } finally {
      await mongoose.connection.db.command({
        collMod: SellerApplication.collection.collectionName,
        validator: {},
      });
    }

    const commitFailureApplicant = await Staff.create({
      email: 'products-commit-failure@example.test',
      role: 'buyer',
      name: 'Commit Failure Applicant',
      isVerified: true,
    });
    const commitFailureApplication = await SellerApplication.create({
      applicant: commitFailureApplicant._id,
      sellerType: 'business',
      status: 'pending',
    });
    await mongoose.connection.db.admin().command({
      configureFailPoint: 'failCommand',
      mode: { times: 1 },
      data: { failCommands: ['commitTransaction'], errorCode: 2 },
    });
    try {
      const failedCommit = await api(
        `/api/auth/admin/seller-applications/${commitFailureApplication._id}/review`,
        tokens.admin,
        { method: 'PATCH', body: { status: 'approved' } },
      );
      assert.equal(failedCommit.status, 500);
      assert.match(failedCommit.body.message, /Check application status/);
      assert.equal((await SellerApplication.findById(commitFailureApplication._id)).status, 'pending');
      assert.equal((await Staff.findById(commitFailureApplicant._id)).role, 'buyer');
    } finally {
      await mongoose.connection.db.admin().command({
        configureFailPoint: 'failCommand',
        mode: 'off',
      });
    }

    const auditFailureApplicant = await Staff.create({
      email: 'products-audit-failure@example.test',
      role: 'buyer',
      name: 'Audit Failure Applicant',
      isVerified: true,
    });
    const auditFailureApplication = await SellerApplication.create({
      applicant: auditFailureApplicant._id,
      sellerType: 'business',
      status: 'pending',
    });
    await mongoose.connection.db.command({
      collMod: AdminAuditLog.collection.collectionName,
      validator: { event: { $ne: 'SELLER_APPLICATION_REVIEWED' } },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    try {
      const failedAudit = await api(
        `/api/auth/admin/seller-applications/${auditFailureApplication._id}/review`,
        tokens.admin,
        { method: 'PATCH', body: { status: 'approved' } },
      );
      assert.equal(failedAudit.status, 500);
      assert.match(failedAudit.body.message, /Check application status/);
      assert.equal((await SellerApplication.findById(auditFailureApplication._id)).status, 'pending');
      assert.equal((await Staff.findById(auditFailureApplicant._id)).role, 'buyer');
      assert.equal(await AdminAuditLog.countDocuments({
        event: 'SELLER_APPLICATION_REVIEWED',
        targetId: auditFailureApplication._id.toString(),
      }), 0);
    } finally {
      await mongoose.connection.db.command({
        collMod: AdminAuditLog.collection.collectionName,
        validator: {},
      });
    }
  } catch (error) {
    const details = serverOutput || 'No API server output was captured.';
    const mongoLog = fs.existsSync(mongoLogPath)
      ? fs.readFileSync(mongoLogPath, 'utf8').slice(-8_000)
      : 'No MongoDB log was captured.';
    throw new Error(`${error.message}\nAPI process output:\n${details}\nDisposable mongod log:\n${mongoLog}`, {
      cause: error,
    });
  } finally {
    await stopChild(serverProcess);
    if (mongooseConnected) await mongoose.disconnect();
    await stopChild(mongoProcess);
    for (const uploadedFilePath of uploadedFilePaths) {
      if (fs.existsSync(uploadedFilePath)) fs.unlinkSync(uploadedFilePath);
    }
    fs.rmSync(temporaryDirectory, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 500,
    });
    if (fs.existsSync(temporaryDirectory)) {
      throw new Error('Disposable seller products integration data was not cleaned up.');
    }
  }
});
