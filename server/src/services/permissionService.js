function idStr(ref) {
  if (!ref) return '';
  return String(ref._id || ref);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function canViewNote(note, user) {
  if (!note || note.isRemoved || !user) {
    return false;
  }

  const userId = idStr(user._id || user.id);
  const userDeptId = idStr(user.department);
  const ownerId = idStr(note.owner);

  if (ownerId && ownerId === userId) {
    return true;
  }

  switch (note.visibility) {
    case 'private':
      return false;
    case 'department':
      return idStr(note.department) === userDeptId;
    case 'selected_departments':
      return (
        Array.isArray(note.allowedDepartments) &&
        note.allowedDepartments.some((dept) => idStr(dept) === userDeptId)
      );
    case 'all_departments':
      return true;
    default:
      return false;
  }
}

function canModifyNote(note, user) {
  if (!note || note.isRemoved || !user) return false;
  const userId = idStr(user._id || user.id);
  const ownerId = idStr(note.owner);
  return Boolean(ownerId && ownerId === userId);
}

function canDeleteComment(comment, note, user) {
  if (!comment || comment.isDeleted || !user) return false;
  if (!canViewNote(note, user)) return false;
  const userId = idStr(user._id || user.id);
  const commentAuthorId = idStr(comment.author);
  const noteOwnerId = idStr(note.owner);
  return (
    commentAuthorId === userId ||
    noteOwnerId === userId ||
    user.role === 'super_admin' ||
    (user.role === 'hod' && idStr(note.department) === idStr(user.department))
  );
}

function buildVisibleNotesFilter(user) {
  const userId = user._id || user.id;
  const userDeptId = user.department?._id || user.department;

  return {
    isRemoved: false,
    $or: [
      { owner: userId },
      { visibility: 'all_departments' },
      { visibility: 'department', department: userDeptId },
      { visibility: 'selected_departments', allowedDepartments: userDeptId },
    ],
  };
}

function buildSearchNotesFilter(user, query = {}) {
  const visibilityFilter = buildVisibleNotesFilter(user);
  const extraClauses = [];

  if (query.departmentId) {
    extraClauses.push({ department: query.departmentId });
  }

  if (query.semester) {
    extraClauses.push({ semester: Number(query.semester) });
  }

  if (query.subject) {
    extraClauses.push({ subject: new RegExp(`^${escapeRegex(query.subject)}$`, 'i') });
  }

  if (query.extension && query.extension !== 'all') {
    const ext = String(query.extension).toLowerCase();
    if (ext === 'pdf' || ext === '.pdf') {
      extraClauses.push({ 'currentFile.extension': '.pdf' });
    } else if (ext === 'ppt') {
      extraClauses.push({ 'currentFile.extension': { $in: ['.ppt', '.pptx'] } });
    } else if (ext === 'doc') {
      extraClauses.push({ 'currentFile.extension': { $in: ['.doc', '.docx'] } });
    } else {
      const normalized = ext.startsWith('.') ? ext : `.${ext}`;
      extraClauses.push({ 'currentFile.extension': normalized });
    }
  }

  if (query.q && String(query.q).trim()) {
    const regex = new RegExp(escapeRegex(String(query.q).trim()), 'i');
    extraClauses.push({
      $or: [
        { title: regex },
        { subject: regex },
        { description: regex },
        { tags: regex },
      ],
    });
  }

  if (extraClauses.length === 0) {
    return visibilityFilter;
  }

  return {
    $and: [visibilityFilter, ...extraClauses],
  };
}

module.exports = {
  canViewNote,
  canModifyNote,
  canDeleteComment,
  buildVisibleNotesFilter,
  buildSearchNotesFilter,
};
