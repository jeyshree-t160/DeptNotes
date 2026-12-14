const User = require('../models/User');
const { revokeAllUserSessions } = require('../services/tokenService');
const { getSystemSettings, setWatermarkEnabled } = require('../services/settingsService');
const { logAudit } = require('../services/auditService');

async function listUsers(req, res, next) {
  try {
    const filter = { isDeleted: false };

    if (req.user.role === 'hod') {
      filter.department = req.user.department._id;
    } else if (req.query.departmentId) {
      filter.department = req.query.departmentId;
    }

    if (req.query.status) {
      filter.status = req.query.status;
    }
    if (req.query.role) {
      filter.role = req.query.role;
    }

    const users = await User.find(filter)
      .select('name email registerNumber batch role department status createdAt updatedAt')
      .populate('department', 'code name accentColor')
      .sort({ createdAt: -1 });

    return res.json({
      users: users.map((u) => u.toAdminListItem(req.user)),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateUserStatus(req, res, next) {
  try {
    const target = await User.findOne({ _id: req.params.id, isDeleted: false }).populate(
      'department',
      'code name accentColor'
    );

    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (String(target._id) === String(req.user._id)) {
      return res.status(400).json({ error: 'You cannot modify your own account status or role' });
    }

    if (req.user.role === 'hod') {
      const sameDept =
        String(target.department?._id || target.department) ===
        String(req.user.department._id);
      if (!sameDept) {
        return res.status(404).json({ error: 'User not found' });
      }
      if (target.role === 'hod' || target.role === 'super_admin') {
        return res.status(403).json({ error: 'Department admins cannot modify HOD or Super Admin accounts' });
      }
      if (req.body.role && req.body.role === 'hod') {
        return res.status(403).json({ error: 'Only a Super Admin can assign the HOD role' });
      }
    }

    if (target.role === 'super_admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    if (target.role === 'super_admin' && req.body.role) {
      return res.status(403).json({ error: 'Cannot demote a Super Admin via this endpoint' });
    }

    const previousStatus = target.status;
    const previousRole = target.role;

    if (req.body.status) {
      target.status = req.body.status;
      if (req.body.status === 'active') {
        target.lifecycleStatus = 'active';
        target.failedLoginAttempts = 0;
        target.lockUntil = null;
      } else if (req.body.status === 'suspended') {
        target.lifecycleStatus = 'suspended';
      }
    }

    if (req.body.role) {
      target.role = req.body.role;
    }

    await target.save();

    if (target.status === 'suspended') {
      await revokeAllUserSessions(target._id);
    }

    if (req.body.status && req.body.status !== previousStatus) {
      await logAudit({
        action: req.body.status === 'active' ? 'user_approved' : 'user_suspended',
        actor: req.user._id,
        targetType: 'User',
        targetId: target._id,
        department: target.department?._id || target.department,
        req,
        metadata: { previousStatus, newStatus: target.status },
      });
    }

    if (req.body.role && req.body.role !== previousRole) {
      await logAudit({
        action: 'user_role_updated',
        actor: req.user._id,
        targetType: 'User',
        targetId: target._id,
        department: target.department?._id || target.department,
        req,
        metadata: { previousRole, newRole: target.role },
      });
    }

    return res.json({ user: target.toAdminListItem(req.user) });
  } catch (err) {
    return next(err);
  }
}

async function getSettings(_req, res, next) {
  try {
    const settings = await getSystemSettings();
    return res.json({ settings });
  } catch (err) {
    return next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    const watermarkEnabled = await setWatermarkEnabled(req.body.watermarkEnabled, req.user._id);
    await logAudit({
      action: 'settings_updated',
      actor: req.user._id,
      targetType: 'SystemSetting',
      targetId: 'watermarkEnabled',
      department: req.user.department?._id || req.user.department,
      req,
      metadata: { watermarkEnabled },
    });
    const settings = await getSystemSettings();
    return res.json({ settings });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listUsers,
  updateUserStatus,
  getSettings,
  updateSettings,
};
