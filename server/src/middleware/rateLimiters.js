const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');

function shouldSkip() {
  return env.isTest && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true';
}

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkip,
  message: { error: 'Too many requests. Please try again later.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkip,
  message: { error: 'Too many authentication attempts. Please wait 15 minutes.' },
});

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkip,
  message: { error: 'Upload rate limit reached. Please try again later.' },
});

const rosterLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkip,
  message: { error: 'Too many roster requests. Please try again later.' },
});

module.exports = {
  globalLimiter,
  authLimiter,
  uploadLimiter,
  rosterLimiter,
};
