const crypto = require('crypto');
const path = require('path');
const dotenv = require('dotenv');

if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
}

function deriveSecret(baseSecret, purpose) {
  return crypto
    .createHmac('sha256', baseSecret)
    .update(`deptnotes:${purpose}:v1`)
    .digest('hex');
}

function loadEnv() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  const isTest = nodeEnv === 'test';

  const jwtSecret =
    process.env.JWT_SECRET || (isTest ? 'test-jwt-secret-must-be-at-least-32-chars-long' : '');
  if (!jwtSecret || jwtSecret.length < 16) {
    throw new Error('JWT_SECRET must be configured in environment variables');
  }

  const mongoUri = process.env.MONGO_URI || '';
  if (!isTest && !mongoUri) {
    throw new Error('MONGO_URI must be configured in environment variables');
  }

  const rawClientOrigin = (
    process.env.CLIENT_ORIGIN ||
    (isProd ? '' : 'http://localhost:5173')
  ).trim();
  if (isProd && !rawClientOrigin) {
    throw new Error('CLIENT_ORIGIN must be configured in production');
  }

  const allowedOrigins = rawClientOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET || deriveSecret(jwtSecret, 'refresh-secret');
  const csrfSecret = process.env.CSRF_SECRET || deriveSecret(jwtSecret, 'csrf-secret');

  const rawUploadDir = (process.env.UPLOAD_DIR || '').trim() || 'uploads';
  const uploadDir = path.resolve(__dirname, '../../', rawUploadDir);

  return {
    nodeEnv,
    isProd,
    isTest,
    port: Number(process.env.PORT) || 5000,
    mongoUri,
    jwtSecret,
    jwtRefreshSecret,
    csrfSecret,
    accessTokenTtl: '15m',
    accessTokenMaxAgeMs: 15 * 60 * 1000,
    refreshTokenTtlDays: 7,
    refreshTokenMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
    clientOrigin: allowedOrigins[0] || '',
    allowedOrigins,
    uploadDir,
    clamavEnabled: process.env.CLAMAV_ENABLED === 'true',
    watermarkEnabled: process.env.WATERMARK_ENABLED === 'true',
  };
}

module.exports = loadEnv();
