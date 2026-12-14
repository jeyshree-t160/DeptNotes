const REGISTER_NUMBER_REGEX = /^\d{16}$/;

function isValidRegisterNumber(value) {
  return typeof value === 'string' && REGISTER_NUMBER_REGEX.test(value);
}

function maskRegisterNumber(value) {
  if (!value || typeof value !== 'string') return '';
  if (!REGISTER_NUMBER_REGEX.test(value)) {
    return '••••••••••••••••';
  }
  return `${value.slice(0, 4)}••••••••${value.slice(-4)}`;
}

function canViewFullRegisterNumber(targetUser, viewer) {
  if (!targetUser || !viewer) return false;
  const targetId = String(targetUser._id || targetUser.id || '');
  const viewerId = String(viewer._id || viewer.id || '');
  if (targetId && viewerId && targetId === viewerId) return true;
  if (viewer.role === 'super_admin') return true;
  if (viewer.role === 'hod') {
    const targetDept = String(targetUser.department?._id || targetUser.department || '');
    const viewerDept = String(viewer.department?._id || viewer.department || '');
    return Boolean(targetDept && viewerDept && targetDept === viewerDept);
  }
  return false;
}

module.exports = {
  REGISTER_NUMBER_REGEX,
  isValidRegisterNumber,
  maskRegisterNumber,
  canViewFullRegisterNumber,
};
