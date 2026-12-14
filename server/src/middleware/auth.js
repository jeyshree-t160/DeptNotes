const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');

async function requireAuth(req, res, next) {
  const token = req.cookies?.access_token;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }

  const user = await User.findById(payload.sub).populate('department', 'code name accentColor isActive');
  if (!user || user.isDeleted || user.isPermanentlyPurged) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (user.lifecycleStatus === 'graduated') {
    return res.status(403).json({ error: 'Your student account has graduated and access is deactivated' });
  }

  if (user.lifecycleStatus === 'removed') {
    return res.status(403).json({ error: 'Your student account has been removed' });
  }

  if (user.status === 'pending') {
    return res.status(403).json({ error: 'Your account is pending admin approval' });
  }

  if (user.status === 'suspended' || user.lifecycleStatus === 'suspended') {
    return res.status(403).json({ error: 'Your account has been suspended' });
  }

  req.user = user;
  return next();
}

module.exports = { requireAuth };
