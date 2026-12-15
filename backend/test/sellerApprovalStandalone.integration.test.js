const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { MongoClient } = require('mongodb');
const mongoose = require('mongoose');
const SellerApplication = require('../models/SellerApplication');
const Staff = require('../models/Staff');
const { reviewSellerApplication } = require('../controllers/adminController');
const { transactionCapabilityFromHello } = require('../utils/mongoCapabilities');

const mongodPath = process.env.PROMOTION_TEST_MONGOD_PATH || process.env.REVIEW_TEST_MONGOD_PATH;

const availablePort = async () => {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
};

const stopMongo = async (process) => {
  if (!process || process.exitCode !== null) return;
  const closed = new Promise((resolve) => process.once('close', resolve));
  process.kill();
  await Promise.race([closed, delay(8_000)]);
  if (process.exitCode === null) {
    process.kill('SIGKILL');
    await Promise.race([closed, delay(2_000)]);
  }
};

test('standalone MongoDB returns 503 without changing Seller approval records', {
  skip: !mongodPath || !fs.existsSync(mongodPath)
    ? 'Set PROMOTION_TEST_MONGOD_PATH or REVIEW_TEST_MONGOD_PATH to a MongoDB server executable.'
    : false,
  timeout: 60_000,
}, async () => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'huduma-standalone-approval-'));
  const databasePath = path.join(temporaryDirectory, 'mongo-data');
  const mongoLogPath = path.join(temporaryDirectory, 'mongod.log');
  fs.mkdirSync(databasePath);

  let mongoProcess;
  let connected = false;
  try {
    const port = await availablePort();
    const databaseName = `huduma_test_seller_approval_standalone_${process.pid}`;
    const mongoUri = `mongodb://127.0.0.1:${port}/${databaseName}?directConnection=true`;
    mongoProcess = spawn(mongodPath, [
      '--dbpath', databasePath,
      '--port', String(port),
      '--bind_ip', '127.0.0.1',
      '--logpath', mongoLogPath,
      '--logappend',
    ], { stdio: 'ignore', windowsHide: true });

    const startupDeadline = Date.now() + 90_000;
    let ready = false;
    while (!ready && Date.now() < startupDeadline) {
      if (mongoProcess.exitCode !== null) {
        throw new Error(`Standalone MongoDB exited with code ${mongoProcess.exitCode}.`);
      }
      const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 1_000 });
      try {
        await client.connect();
        await client.db('admin').command({ ping: 1 });
        ready = true;
      } catch {
        await delay(250);
      } finally {
        await client.close();
      }
    }
    assert.equal(ready, true, 'Standalone MongoDB should start on loopback.');

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5_000 });
    connected = true;
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    const capability = transactionCapabilityFromHello(hello);
    assert.equal(capability.deployment, 'standalone');
    assert.equal(capability.supportsTransactions, false);

    const applicant = await Staff.create({
      email: `standalone-approval-${process.pid}@example.test`,
      role: 'buyer',
      name: 'Standalone Approval Applicant',
      isVerified: true,
    });
    const application = await SellerApplication.create({
      applicant: applicant._id,
      sellerType: 'business',
      status: 'pending',
    });

    const response = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    await reviewSellerApplication({
      params: { applicationId: application._id.toString() },
      body: { status: 'approved' },
      user: { _id: new mongoose.Types.ObjectId() },
    }, response);

    assert.equal(response.statusCode, 503);
    assert.match(response.body.message, /replica set or sharded cluster with transaction support/);
    assert.equal((await SellerApplication.findById(application._id)).status, 'pending');
    assert.equal((await Staff.findById(applicant._id)).role, 'buyer');
  } finally {
    if (connected) await mongoose.disconnect();
    await stopMongo(mongoProcess);
    fs.rmSync(temporaryDirectory, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 500,
    });
    if (fs.existsSync(temporaryDirectory)) {
      throw new Error('Disposable standalone approval data was not cleaned up.');
    }
  }
});
