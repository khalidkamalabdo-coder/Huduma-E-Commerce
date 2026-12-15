const mongoose = require('mongoose');

const sanitizeReviewText = (value, maxLength) => {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:nbsp|amp|lt|gt|quot|apos);/gi, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
};

const normalizeReviewInput = (input = {}) => {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;
  const title = sanitizeReviewText(input.title, 120);
  const content = sanitizeReviewText(input.content, 3000);
  if (content.length < 3) return null;
  return { rating, title, content };
};

const calculateRatingSummary = (reviews) => {
  const approved = reviews.filter((review) => review.status === 'approved');
  const ratingCount = approved.length;
  const ratingAverage = ratingCount
    ? approved.reduce((sum, review) => sum + Number(review.rating || 0), 0) / ratingCount
    : 0;
  return {
    ratingAverage: Math.round(ratingAverage * 100) / 100,
    ratingCount,
  };
};

const isValidReportReason = (reason) => {
  const text = sanitizeReviewText(reason, 500);
  return text.length >= 3;
};

module.exports = {
  calculateRatingSummary,
  isValidReportReason,
  normalizeReviewInput,
  sanitizeReviewText,
};
