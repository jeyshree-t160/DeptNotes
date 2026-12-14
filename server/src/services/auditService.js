const AuditLog = require('../models/AuditLog');
const { maskRegisterNumber } = require('../utils/registerNumber');

const SENSITIVE_KEY_PATTERN = /password|secret|token|cookie|authorization|jwt|hash/i;

function maskInlineRegisterNumbers(text) {
  return text.replace(/\b\d{16}\b/g, (match) => maskRegisterNumber(match));
}

function sanitizeMetadata(input, depth = 0) {
  if (depth > 3 || input === null || input === undefined) {
    return undefined;
  }
  if (Array.isArray(input)) {
    return input.slice(0, 20).map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(input)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) continue;
      if (/registerNumber/i.test(key) && typeof value === 'string') {
        out[key] = maskRegisterNumber(value);
        continue;
      }
      const cleaned = sanitizeMetadata(value, depth + 1);
      if (cleaned !== undefined) {
        out[key] = cleaned;
      }
    }
    return out;
  }
  if (typeof input === 'string') {
    return maskInlineRegisterNumbers(input).slice(0, 300);
  }
  if (typeof input === 'number' || typeof input === 'boolean') {
    return input;
  }
  return String(input).slice(0, 100);
}

function getClientIp(req) {
  if (!req) return '';
  return (req.ip || req.socket?.remoteAddress || '').toString().slice(0, 100);
}

async function logAudit({
  action,
  actor = null,
  targetType = '',
  targetId = '',
  department = null,
  req = null,
  metadata = {},
}) {
  try {
    await AuditLog.create({
      action,
      actor: actor?._id || actor || null,
      targetType,
      targetId: targetId ? String(targetId) : '',
      department: department?._id || department || null,
      ip: getClientIp(req),
      userAgent: req ? String(req.get('user-agent') || '').slice(0, 250) : '',
      metadata: sanitizeMetadata(metadata) || {},
    });
  } catch (err) {
    // Audit write failures must not leak secrets or crash request handling
    if (process.env.NODE_ENV !== 'test') {
      console.error('Audit log write failed:', err.message);
    }
  }
}

module.exports = { logAudit, getClientIp };
