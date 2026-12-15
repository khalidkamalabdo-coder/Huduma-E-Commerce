const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const ProductReview = require('../models/ProductReview');
const {
  calculateRatingSummary,
  isValidReportReason,
  normalizeReviewInput,
  sanitizeReviewText,
} = require('../utils/reviews');

test('review verification defaults to false unless a qualifying backend purchase is found', () => {
  const review = new ProductReview({
    product: new mongoose.Types.ObjectId(),
    customer: new mongoose.Types.ObjectId(),
    order: new mongoose.Types.ObjectId(),
    rating: 5,
    content: 'Verified review fixture.',
  });
  assert.equal(review.verifiedPurchase, false);
});

test('normalizes review rating, title, and content while rejecting unsafe or incomplete reviews', () => {
  assert.deepEqual(normalizeReviewInput({
    rating: '5',
    title: '  Excellent <b>quality</b>  ',
    content: '  Fast <script>alert(1)</script> delivery and great service. ',
  }), {
    rating: 5,
    title: 'Excellent quality',
    content: 'Fast alert(1) delivery and great service.',
  });
  assert.equal(normalizeReviewInput({ rating: 0, content: 'Too low' }), null);
  assert.equal(normalizeReviewInput({ rating: 6, content: 'Too high' }), null);
  assert.equal(normalizeReviewInput({ rating: 3, content: '  ' }), null);
  assert.equal(normalizeReviewInput({ rating: 'not-a-number', content: 'Valid text' }), null);
});

test('sanitizes review text and validates report reasons', () => {
  assert.equal(
    sanitizeReviewText('<img src=x onerror=alert(1)>  Hello\nworld\u0000', 100),
    'Hello world',
  );
  assert.equal(isValidReportReason('Spam'), true);
  assert.equal(isValidReportReason(' x '), false);
});

test('calculates ratings only from approved review records', () => {
  assert.deepEqual(calculateRatingSummary([
    { rating: 5, status: 'approved' },
    { rating: 3, status: 'approved' },
    { rating: 1, status: 'pending' },
    { rating: 1, status: 'rejected' },
  ]), { ratingAverage: 4, ratingCount: 2 });
  assert.deepEqual(calculateRatingSummary([
    { rating: 5, status: 'pending' },
  ]), { ratingAverage: 0, ratingCount: 0 });
});
