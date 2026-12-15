const assert = require('node:assert/strict');
const { test } = require('node:test');
const mongoose = require('mongoose');
const { reviewSellerApplication } = require('../controllers/adminController');

test('seller approval fails safely when MongoDB transactions are unavailable', async () => {
  const originalStartSession = mongoose.startSession;
  let sessionEnded = false;
  mongoose.startSession = async () => ({
    withTransaction: async () => {
      throw Object.assign(new Error('Transaction numbers are only allowed on a replica set member or mongos'), {
        code: 20,
      });
    },
    endSession: async () => {
      sessionEnded = true;
    },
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

  try {
    await reviewSellerApplication({
      params: { applicationId: '507f1f77bcf86cd799439011' },
      body: { status: 'approved' },
      user: { _id: '507f1f77bcf86cd799439012' },
    }, response);
  } finally {
    mongoose.startSession = originalStartSession;
  }

  assert.equal(response.statusCode, 503);
  assert.match(response.body.message, /replica set or sharded cluster with transaction support/);
  assert.equal(sessionEnded, true);
});
