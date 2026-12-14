function idStr(ref) {
  if (!ref) return '';
  return String(ref._id || ref);
}

async function syncAnnouncementStatuses(AnnouncementModel, now = new Date()) {
  // 1. Publish scheduled announcements whose publishAt has arrived (and not already expired)
  await AnnouncementModel.updateMany(
    {
      status: 'scheduled',
      publishAt: { $lte: now },
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    },
    {
      $set: { status: 'published', publishedAt: now },
    }
  );

  // 2. Expire announcements past their expiresAt
  await AnnouncementModel.updateMany(
    {
      status: { $in: ['published', 'scheduled'] },
      expiresAt: { $ne: null, $lte: now },
    },
    {
      $set: { status: 'expired' },
    }
  );
}

function canManageAnnouncement(announcement, user) {
  if (!announcement || !user) return false;
  if (user.role === 'super_admin') return true;
  if (user.role === 'hod') {
    return !announcement.isGlobal && idStr(announcement.department) === idStr(user.department);
  }
  if (user.role === 'faculty') {
    return idStr(announcement.author) === idStr(user._id || user.id);
  }
  return false;
}

function matchesAudience(announcement, user, now = new Date()) {
  if (announcement.status !== 'published') return false;
  if (announcement.expiresAt && new Date(announcement.expiresAt).getTime() <= now.getTime()) {
    return false;
  }

  const userDeptId = idStr(user.department);
  if (announcement.isGlobal) {
    if (
      announcement.audienceScope === 'selected_departments' ||
      (Array.isArray(announcement.targetDepartments) && announcement.targetDepartments.length > 0)
    ) {
      const allowed = announcement.targetDepartments.some((d) => idStr(d) === userDeptId);
      if (!allowed) return false;
    }
  } else if (idStr(announcement.department) !== userDeptId) {
    return false;
  }

  if (Array.isArray(announcement.targetRoles) && announcement.targetRoles.length > 0) {
    if (!announcement.targetRoles.includes(user.role)) {
      return false;
    }
  }

  if (announcement.targetBatch && user.role === 'student') {
    if (Number(user.batch) !== Number(announcement.targetBatch)) {
      return false;
    }
  }

  return true;
}

function canViewAnnouncement(announcement, user, now = new Date()) {
  if (!announcement || !user) return false;
  if (canManageAnnouncement(announcement, user)) return true;
  return matchesAudience(announcement, user, now);
}

function buildPublishedFeedFilter(user, now = new Date()) {
  const userDeptId = user.department?._id || user.department;

  const deptVisibility = {
    $or: [
      { isGlobal: false, department: userDeptId },
      {
        isGlobal: true,
        audienceScope: { $in: ['all', 'roles'] },
        $or: [
          { targetDepartments: { $size: 0 } },
          { targetDepartments: userDeptId },
        ],
      },
      {
        isGlobal: true,
        audienceScope: 'selected_departments',
        targetDepartments: userDeptId,
      },
    ],
  };

  const roleVisibility = {
    $or: [
      { targetRoles: { $size: 0 } },
      { targetRoles: user.role },
    ],
  };

  const clauses = [
    { status: 'published' },
    { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
    deptVisibility,
    roleVisibility,
  ];

  if (user.role === 'student') {
    clauses.push({
      $or: [
        { targetBatch: null },
        ...(user.batch ? [{ targetBatch: Number(user.batch) }] : []),
      ],
    });
  }

  return { $and: clauses };
}

function sortAnnouncements(list) {
  return [...list].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) {
      return a.pinned ? -1 : 1;
    }
    if (a.priority !== b.priority) {
      return a.priority === 'important' ? -1 : 1;
    }
    const timeA = new Date(a.publishedAt || a.createdAt).getTime();
    const timeB = new Date(b.publishedAt || b.createdAt).getTime();
    return timeB - timeA;
  });
}

module.exports = {
  syncAnnouncementStatuses,
  canManageAnnouncement,
  canViewAnnouncement,
  buildPublishedFeedFilter,
  sortAnnouncements,
};
