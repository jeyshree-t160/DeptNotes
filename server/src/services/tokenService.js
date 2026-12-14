const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const RefreshSession = require('../models/RefreshSession');
const User = require('../models/User');
const { getClientIp, logAudit } = require('./auditService');

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function signAccessToken(user) {
  const deptId = user.department?._id || user.department;
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      dept: String(deptId),
    },
    env.jwtSecret,
    {
      expiresIn: env.accessTokenTtl,
      algorithm: 'HS256',
    }
  );
}

function signRefreshToken(userId, familyId, jti) {
  return jwt.sign(
    {
      sub: String(userId),
      familyId,
      jti,
    },
    env.jwtRefreshSecret,
    {
      expiresIn: `${env.refreshTokenTtlDays}d`,
      algorithm: 'HS256',
    }
  );
}

function cookieBaseOptions() {
  return {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'lax',
  };
}

function setAuthCookies(res, accessToken, refreshToken) {
  const base = cookieBaseOptions();
  res.cookie('access_token', accessToken, {
    ...base,
    maxAge: env.accessTokenMaxAgeMs,
    path: '/',
  });
  res.cookie('refresh_token', refreshToken, {
    ...base,
    maxAge: env.refreshTokenMaxAgeMs,
    path: '/api/auth',
  });
}

function clearAuthCookies(res) {
  const base = cookieBaseOptions();
  res.clearCookie('access_token', { ...base, path: '/' });
  res.clearCookie('refresh_token', { ...base, path: '/api/auth' });
}

async function issueSessionTokens(user, req, res) {
  const familyId = crypto.randomUUID();
  const jti = crypto.randomUUID();
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user._id, familyId, jti);
  const expiresAt = new Date(Date.now() + env.refreshTokenMaxAgeMs);

  await RefreshSession.create({
    user: user._id,
    familyId,
    tokenHash: hashToken(refreshToken),
    expiresAt,
    ip: getClientIp(req),
    userAgent: String(req?.get('user-agent') || '').slice(0, 250),
  });

  setAuthCookies(res, accessToken, refreshToken);
  return { accessToken, refreshToken };
}

async function rotateRefreshToken(rawRefreshToken, req, res) {
  if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
    return { ok: false, reason: 'missing' };
  }

  let payload;
  try {
    payload = jwt.verify(rawRefreshToken, env.jwtRefreshSecret, {
      algorithms: ['HS256'],
    });
  } catch {
    return { ok: false, reason: 'invalid_jwt' };
  }

  const tokenHash = hashToken(rawRefreshToken);
  const session = await RefreshSession.findOne({ tokenHash });

  if (!session) {
    return { ok: false, reason: 'not_found' };
  }

  if (session.revokedAt) {
    // Reuse of an already-rotated token indicates possible theft; revoke the entire family.
    await RefreshSession.updateMany(
      { familyId: session.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    await logAudit({
      action: 'token_reuse_detected',
      actor: session.user,
      targetType: 'RefreshSession',
      targetId: session.familyId,
      req,
    });
    clearAuthCookies(res);
    return { ok: false, reason: 'reuse_detected' };
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    session.revokedAt = new Date();
    await session.save();
    clearAuthCookies(res);
    return { ok: false, reason: 'expired' };
  }

  const user = await User.findById(payload.sub).populate('department', 'code name accentColor isActive');
  if (!user || !user.isAccountActive()) {
    await RefreshSession.updateMany(
      { user: session.user, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    clearAuthCookies(res);
    return { ok: false, reason: 'user_inactive' };
  }

  const nextJti = crypto.randomUUID();
  const nextAccessToken = signAccessToken(user);
  const nextRefreshToken = signRefreshToken(user._id, session.familyId, nextJti);
  const nextHash = hashToken(nextRefreshToken);
  const expiresAt = new Date(Date.now() + env.refreshTokenMaxAgeMs);

  session.revokedAt = new Date();
  session.replacedByHash = nextHash;
  await session.save();

  await RefreshSession.create({
    user: user._id,
    familyId: session.familyId,
    tokenHash: nextHash,
    expiresAt,
    ip: getClientIp(req),
    userAgent: String(req?.get('user-agent') || '').slice(0, 250),
  });

  setAuthCookies(res, nextAccessToken, nextRefreshToken);
  return { ok: true, user };
}

async function revokeSession(rawRefreshToken) {
  if (!rawRefreshToken || typeof rawRefreshToken !== 'string') return;
  const tokenHash = hashToken(rawRefreshToken);
  await RefreshSession.updateOne(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

async function revokeAllUserSessions(userId) {
  await RefreshSession.updateMany(
    { user: userId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

module.exports = {
  hashToken,
  signAccessToken,
  issueSessionTokens,
  rotateRefreshToken,
  revokeSession,
  revokeAllUserSessions,
  clearAuthCookies,
};
