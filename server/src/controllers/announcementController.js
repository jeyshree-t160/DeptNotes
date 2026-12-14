const fs = require('fs');
const Announcement = require('../models/Announcement');
const AnnouncementRead = require('../models/AnnouncementRead');
const Department = require('../models/Department');
const { validateUploadedFile } = require('../services/fileSecurityService');
const { scanFileForViruses } = require('../services/virusScanService');
const {
  sanitizeOriginalFilename,
  moveToPrivateStorage,
  resolveSafeNotePath,
  deleteStoredFile,
  safeUnlink,
} = require('../services/storageService');
const {
  syncAnnouncementStatuses,
  canManageAnnouncement,
  canViewAnnouncement,
  buildPublishedFeedFilter,
  sortAnnouncements,
} = require('../services/announcementService');
const { logAudit } = require('../services/auditService');

function buildContentDisposition(dispositionType, originalName) {
  const clean = sanitizeOriginalFilename(originalName).replace(/["\r\n\\]/g, '_');
  const encoded = encodeURIComponent(clean);
  return `${dispositionType}; filename="${clean}"; filename*=UTF-8''${encoded}`;
}

async function createAnnouncement(req, res, next) {
  const tempPath = req.file?.path;
  try {
    const {
      title,
      message,
      audienceScope,
      targetDepartments,
      targetRoles,
      targetBatch,
      priority,
      pinned,
      status,
      publishAt,
      expiresAt,
    } = req.body;

    const now = new Date();
    const isSuperAdmin = req.user.role === 'super_admin';
    let isGlobal = false;
    let resolvedDeptIds = [req.user.department._id];

    if (!isSuperAdmin) {
      if (
        audienceScope === 'selected_departments' &&
        targetDepartments.some((d) => String(d) !== String(req.user.department._id))
      ) {
        return res.status(403).json({
          error: 'Faculty and HODs can only publish announcements to their own department',
        });
      }
      if (
        targetDepartments.length > 0 &&
        targetDepartments.some((d) => String(d) !== String(req.user.department._id))
      ) {
        return res.status(403).json({
          error: 'Faculty and HODs can only publish announcements to their own department',
        });
      }
    } else {
      isGlobal = true;
      if (audienceScope === 'selected_departments') {
        if (targetDepartments.length === 0) {
          return res.status(400).json({
            error: 'Select at least one department when targeting selected departments',
          });
        }
        const found = await Department.find({
          _id: { $in: targetDepartments },
          isActive: true,
        }).select('_id');
        if (found.length !== new Set(targetDepartments).size) {
          return res.status(400).json({ error: 'One or more selected departments are invalid' });
        }
        resolvedDeptIds = found.map((d) => d._id);
      } else if (targetDepartments.length > 0) {
        const found = await Department.find({
          _id: { $in: targetDepartments },
          isActive: true,
        }).select('_id');
        if (found.length !== new Set(targetDepartments).size) {
          return res.status(400).json({ error: 'One or more selected departments are invalid' });
        }
        resolvedDeptIds = found.map((d) => d._id);
      } else {
        resolvedDeptIds = [];
      }
    }

    let attachmentMeta = null;
    if (req.file) {
      const fileMeta = await validateUploadedFile(tempPath, req.file.originalname);
      await scanFileForViruses(tempPath);
      const stored = await moveToPrivateStorage(tempPath, fileMeta.extension);
      attachmentMeta = {
        storedName: stored.storedName,
        originalName: sanitizeOriginalFilename(req.file.originalname),
        extension: fileMeta.extension,
        mimeType: fileMeta.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
      };
    }

    let finalStatus = status;
    let publishedAt = null;
    if (expiresAt && expiresAt <= now) {
      finalStatus = 'expired';
    } else if (finalStatus === 'published') {
      publishedAt = now;
    } else if (finalStatus === 'scheduled' && publishAt && publishAt <= now) {
      finalStatus = 'published';
      publishedAt = now;
    }

    const announcement = await Announcement.create({
      title,
      message,
      author: req.user._id,
      department: req.user.department._id,
      isGlobal,
      audienceScope: !isSuperAdmin && audienceScope === 'selected_departments' ? 'all' : audienceScope,
      targetDepartments: resolvedDeptIds,
      targetRoles,
      targetBatch,
      priority,
      pinned,
      status: finalStatus,
      publishAt,
      publishedAt,
      expiresAt,
      attachment: attachmentMeta,
    });

    await announcement.populate([
      { path: 'department', select: 'code name accentColor' },
      { path: 'targetDepartments', select: 'code name accentColor' },
      {
        path: 'author',
        select: 'name role department isDeleted',
        populate: { path: 'department', select: 'code name' },
      },
    ]);

    await logAudit({
      action: 'announcement_created',
      actor: req.user._id,
      targetType: 'Announcement',
      targetId: announcement._id,
      department: req.user.department._id,
      req,
      metadata: {
        status: finalStatus,
        priority,
        pinned,
        isGlobal,
        hasAttachment: Boolean(attachmentMeta),
      },
    });

    if (finalStatus === 'published') {
      await logAudit({
        action: 'announcement_published',
        actor: req.user._id,
        targetType: 'Announcement',
        targetId: announcement._id,
        department: req.user.department._id,
        req,
      });
    }

    return res.status(201).json({
      announcement: announcement.toSafeResponse({ currentUserId: req.user._id, isRead: true }),
    });
  } catch (err) {
    return next(err);
  } finally {
    await safeUnlink(tempPath);
  }
}

async function listAnnouncements(req, res, next) {
  try {
    const now = new Date();
    await syncAnnouncementStatuses(Announcement, now);

    const { scope, status, priority } = req.query;
    let filter;

    if (scope === 'manage' && req.user.role !== 'student') {
      const manageClauses = [];
      if (req.user.role === 'hod') {
        manageClauses.push({ isGlobal: false, department: req.user.department._id });
      } else if (req.user.role === 'faculty') {
        manageClauses.push({ author: req.user._id });
      }
      if (status && status !== 'all') {
        manageClauses.push({ status });
      }
      if (priority) {
        manageClauses.push({ priority });
      }
      filter = manageClauses.length > 0 ? { $and: manageClauses } : {};
    } else {
      filter = buildPublishedFeedFilter(req.user, now);
      if (priority) {
        filter.$and.push({ priority });
      }
    }

    const docs = await Announcement.find(filter)
      .populate('department', 'code name accentColor')
      .populate('targetDepartments', 'code name accentColor')
      .populate({
        path: 'author',
        select: 'name role department isDeleted',
        populate: { path: 'department', select: 'code name' },
      })
      .sort({ pinned: -1, createdAt: -1 })
      .limit(100);

    const sorted = sortAnnouncements(docs);
    const ids = sorted.map((a) => a._id);
    const readRows = await AnnouncementRead.find({
      user: req.user._id,
      announcement: { $in: ids },
    })
      .select('announcement')
      .lean();
    const readSet = new Set(readRows.map((r) => String(r.announcement)));

    return res.json({
      announcements: sorted.map((a) =>
        a.toSafeResponse({
          currentUserId: req.user._id,
          isRead: readSet.has(String(a._id)),
        })
      ),
    });
  } catch (err) {
    return next(err);
  }
}

async function getUnreadCount(req, res, next) {
  try {
    const now = new Date();
    await syncAnnouncementStatuses(Announcement, now);

    const filter = buildPublishedFeedFilter(req.user, now);
    const docs = await Announcement.find(filter)
      .populate('department', 'code name accentColor')
      .sort({ pinned: -1, createdAt: -1 })
      .limit(100);

    const sorted = sortAnnouncements(docs);
    const ids = sorted.map((a) => a._id);

    const readRows = await AnnouncementRead.find({
      user: req.user._id,
      announcement: { $in: ids },
    })
      .select('announcement')
      .lean();
    const readSet = new Set(readRows.map((r) => String(r.announcement)));

    const unreadDocs = sorted.filter((a) => !readSet.has(String(a._id)));

    return res.json({
      unreadCount: unreadDocs.length,
      recentUnread: unreadDocs.slice(0, 5).map((a) => ({
        id: a._id,
        title: a.title,
        priority: a.priority,
        pinned: a.pinned,
        departmentCode: a.isGlobal ? 'ALL' : a.department?.code,
        createdAt: a.publishedAt || a.createdAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

async function getAnnouncementById(req, res, next) {
  try {
    const now = new Date();
    await syncAnnouncementStatuses(Announcement, now);

    const announcement = await Announcement.findById(req.params.id)
      .populate('department', 'code name accentColor')
      .populate('targetDepartments', 'code name accentColor')
      .populate({
        path: 'author',
        select: 'name role department isDeleted',
        populate: { path: 'department', select: 'code name' },
      });

    if (!announcement || !canViewAnnouncement(announcement, req.user, now)) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    const readRow = await AnnouncementRead.findOne({
      user: req.user._id,
      announcement: announcement._id,
    }).lean();

    return res.json({
      announcement: announcement.toSafeResponse({
        currentUserId: req.user._id,
        isRead: Boolean(readRow),
      }),
    });
  } catch (err) {
    return next(err);
  }
}

async function markAsRead(req, res, next) {
  try {
    const now = new Date();
    await syncAnnouncementStatuses(Announcement, now);

    const announcement = await Announcement.findById(req.params.id);
    if (!announcement || !canViewAnnouncement(announcement, req.user, now)) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    await AnnouncementRead.updateOne(
      { user: req.user._id, announcement: announcement._id },
      { $setOnInsert: { user: req.user._id, announcement: announcement._id, readAt: now } },
      { upsert: true }
    );

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
}

async function markAllAsRead(req, res, next) {
  try {
    const now = new Date();
    await syncAnnouncementStatuses(Announcement, now);

    const filter = buildPublishedFeedFilter(req.user, now);
    const docs = await Announcement.find(filter).select('_id').limit(200).lean();

    if (docs.length > 0) {
      await AnnouncementRead.bulkWrite(
        docs.map((d) => ({
          updateOne: {
            filter: { user: req.user._id, announcement: d._id },
            update: { $setOnInsert: { user: req.user._id, announcement: d._id, readAt: now } },
            upsert: true,
          },
        }))
      );
    }

    return res.json({ ok: true, markedCount: docs.length });
  } catch (err) {
    return next(err);
  }
}

async function updateAnnouncement(req, res, next) {
  try {
    const now = new Date();
    await syncAnnouncementStatuses(Announcement, now);

    const announcement = await Announcement.findById(req.params.id);
    if (!announcement || !canViewAnnouncement(announcement, req.user, now)) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    if (!canManageAnnouncement(announcement, req.user)) {
      return res.status(403).json({ error: 'Insufficient permissions to modify this announcement' });
    }

    const isSuperAdmin = req.user.role === 'super_admin';
    const prevStatus = announcement.status;

    if (!isSuperAdmin && req.body.targetDepartments) {
      if (req.body.targetDepartments.some((d) => String(d) !== String(announcement.department))) {
        return res.status(403).json({
          error: 'You can only target your own department',
        });
      }
    }

    const fields = [
      'title',
      'message',
      'audienceScope',
      'targetRoles',
      'targetBatch',
      'priority',
      'pinned',
      'publishAt',
      'expiresAt',
    ];
    for (const field of fields) {
      if (req.body[field] !== undefined) {
        announcement[field] = req.body[field];
      }
    }

    if (isSuperAdmin && req.body.targetDepartments !== undefined) {
      if (req.body.targetDepartments.length > 0) {
        const found = await Department.find({
          _id: { $in: req.body.targetDepartments },
          isActive: true,
        }).select('_id');
        if (found.length !== new Set(req.body.targetDepartments).size) {
          return res.status(400).json({ error: 'One or more target departments are invalid' });
        }
        announcement.targetDepartments = found.map((d) => d._id);
      } else {
        announcement.targetDepartments = [];
      }
    }

    if (req.body.status !== undefined) {
      if (req.body.status === 'scheduled' && !announcement.publishAt) {
        return res.status(400).json({ error: 'Publish date is required for scheduled status' });
      }
      announcement.status = req.body.status;
      if (req.body.status === 'published') {
        announcement.publishedAt = announcement.publishedAt || now;
      }
    }

    if (announcement.expiresAt && announcement.expiresAt <= now && announcement.status === 'published') {
      announcement.status = 'expired';
    }

    await announcement.save();

    await announcement.populate([
      { path: 'department', select: 'code name accentColor' },
      { path: 'targetDepartments', select: 'code name accentColor' },
      {
        path: 'author',
        select: 'name role department isDeleted',
        populate: { path: 'department', select: 'code name' },
      },
    ]);

    let auditAction = 'announcement_updated';
    if (announcement.status !== prevStatus) {
      if (announcement.status === 'published') auditAction = 'announcement_published';
      else if (announcement.status === 'draft') auditAction = 'announcement_unpublished';
      else if (announcement.status === 'archived') auditAction = 'announcement_archived';
    }

    await logAudit({
      action: auditAction,
      actor: req.user._id,
      targetType: 'Announcement',
      targetId: announcement._id,
      department: announcement.department?._id || announcement.department,
      req,
      metadata: { previousStatus: prevStatus, newStatus: announcement.status },
    });

    return res.json({
      announcement: announcement.toSafeResponse({ currentUserId: req.user._id, isRead: true }),
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteAnnouncement(req, res, next) {
  try {
    const now = new Date();
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement || !canViewAnnouncement(announcement, req.user, now)) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    if (!canManageAnnouncement(announcement, req.user)) {
      return res.status(403).json({ error: 'Insufficient permissions to delete this announcement' });
    }

    if (announcement.attachment?.storedName) {
      await deleteStoredFile(announcement.attachment.storedName);
    }

    await AnnouncementRead.deleteMany({ announcement: announcement._id });
    await Announcement.deleteOne({ _id: announcement._id });

    await logAudit({
      action: 'announcement_deleted',
      actor: req.user._id,
      targetType: 'Announcement',
      targetId: announcement._id,
      department: announcement.department,
      req,
    });

    return res.json({ message: 'Announcement deleted' });
  } catch (err) {
    return next(err);
  }
}

async function downloadAttachment(req, res, next) {
  try {
    const now = new Date();
    await syncAnnouncementStatuses(Announcement, now);

    const announcement = await Announcement.findById(req.params.id);
    if (!announcement || !canViewAnnouncement(announcement, req.user, now)) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    if (!announcement.attachment?.storedName) {
      return res.status(404).json({ error: 'No attachment on this announcement' });
    }

    const filePath = resolveSafeNotePath(announcement.attachment.storedName);
    try {
      await fs.promises.access(filePath, fs.constants.R_OK);
    } catch {
      return res.status(404).json({ error: 'Attachment file not found' });
    }

    await logAudit({
      action: 'announcement_attachment_downloaded',
      actor: req.user._id,
      targetType: 'Announcement',
      targetId: announcement._id,
      department: req.user.department._id,
      req,
      metadata: { extension: announcement.attachment.extension },
    });

    const isInline = req.query.inline === 'true' && announcement.attachment.extension === '.pdf';
    res.setHeader('Content-Type', announcement.attachment.mimeType);
    res.setHeader(
      'Content-Disposition',
      buildContentDisposition(isInline ? 'inline' : 'attachment', announcement.attachment.originalName)
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');

    const stream = fs.createReadStream(filePath);
    stream.on('error', next);
    return stream.pipe(res);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createAnnouncement,
  listAnnouncements,
  getUnreadCount,
  getAnnouncementById,
  markAsRead,
  markAllAsRead,
  updateAnnouncement,
  deleteAnnouncement,
  downloadAttachment,
};
