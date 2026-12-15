const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { MongoBinary } = require('mongodb-memory-server-core');
require('dotenv').config({
  path: path.resolve(__dirname, '..', '.env.test.local'),
  quiet: true,
});

async function runTests() {
  const configuredMongoPath = process.env.HUDUMA_TEST_MONGOD_PATH;
  const mongodPath = configuredMongoPath
    ? path.resolve(configuredMongoPath)
    : await MongoBinary.getPath({
      version: process.env.HUDUMA_TEST_MONGODB_VERSION || '7.0.14',
    });
  if (!fs.existsSync(mongodPath)) {
    throw new Error(`MongoDB test executable does not exist: ${mongodPath}`);
  }
  const testEnvironment = {
    ...process.env,
    PROMOTION_TEST_MONGOD_PATH: mongodPath,
    REVIEW_TEST_MONGOD_PATH: mongodPath,
  };
  delete testEnvironment.MONGO_URI;
  delete testEnvironment.MONGODB_URI;
  delete testEnvironment.MONGO_URL;
  delete testEnvironment.DATABASE_URL;

  const result = spawnSync(
    process.execPath,
    ['--test', 'test/*.test.js', '--test-concurrency=1'],
    {
      cwd: path.resolve(__dirname, '..'),
      env: testEnvironment,
      stdio: 'inherit',
    },
  );

  if (result.error) throw result.error;
  process.exitCode = Number.isInteger(result.status) ? result.status : 1;
}

runTests().catch((error) => {
  console.error('Unable to prepare the isolated MongoDB test environment:', error);
  process.exitCode = 1;
});
