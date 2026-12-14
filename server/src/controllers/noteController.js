const fs = require('fs');
const Note = require('../models/Note');
const Comment = require('../models/Comment');
const Department = require('../models/Department');
const { validateUploadedFile } = require('../services/fileSecurityService');
const { scanFileForViruses } = require('../services/virusScanService');
const { analyzeImageHeavyContent } = require('../services/imageHeuristicService');
const {
  sanitizeOriginalFilename,
  moveToPrivateStorage,
  resolveSafeNotePath,
  safeUnlink,
} = require('../services/storageService');
const {
  canViewNote,
  canDeleteComment,
  buildSearchNotesFilter,
} = require('../services/permissionService');
const { isWatermarkEnabled } = require('../services/settingsService');
const { watermarkPdfBuffer } = require('../services/watermarkService');
const { logAudit } = require('../services/auditService');

function buildContentDisposition(dispositionType, originalName) {
  const clean = sanitizeOriginalFilename(originalName).replace(/["\r\n\\]/g, '_');
  const encoded = encodeURIComponent(clean);
  return `${dispositionType}; filename="${clean}"; filename*=UTF-8''${encoded}`;
}

async function createNote(req, res, next) {
  const tempPath = req.file?.path;
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'A document file (.pdf, .ppt, .pptx, .doc, or .docx) is required.',
      });
    }

    const { title, description, subject, semester, tags, visibility, allowedDepartments } = req.body;

    let verifiedAllowedDepts = [];
    if (visibility === 'selected_departments') {
      const found = await Department.find({
        _id: { $in: allowedDepartments },
        isActive: true,
      }).select('_id');
      if (found.length !== new Set(allowedDepartments).size) {
        return res.status(400).json({ error: 'One or more selected departments are invalid.' });
      }
      verifiedAllowedDepts = found.map((d) => d._id);
    }

    const fileMeta = await validateUploadedFile(tempPath, req.file.originalname);
    await scanFileForViruses(tempPath);
    const heuristic = await analyzeImageHeavyContent(tempPath, fileMeta.extension);
    const stored = await moveToPrivateStorage(tempPath, fileMeta.extension);
    const sanitizedOriginalName = sanitizeOriginalFilename(req.file.originalname);

    const note = await Note.create({
      title,
      description,
      subject,
      semester,
      tags: [...new Set(tags)],
      visibility,
      allowedDepartments: verifiedAllowedDepts,
      department: req.user.department._id,
      owner: req.user._id,
      ownerDisplayName: req.user.name,
      currentFile: {
        storedName: stored.storedName,
        originalName: sanitizedOriginalName,
        extension: fileMeta.extension,
        mimeType: fileMeta.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        uploadedAt: new Date(),
      },
      flaggedForReview: heuristic.flaggedForReview,
      flagReason: heuristic.flagReason,
      reviewStatus: heuristic.flaggedForReview ? 'flagged' : 'clean',
    });

    await note.populate([
      { path: 'department', select: 'code name accentColor' },
      { path: 'allowedDepartments', select: 'code name accentColor' },
      { path: 'owner', select: 'name department isDeleted', populate: { path: 'department', select: 'code name' } },
    ]);

    await logAudit({
      action: 'note_uploaded',
      actor: req.user._id,
      targetType: 'Note',
      targetId: note._id,
      department: req.user.department._id,
      req,
      metadata: {
        extension: fileMeta.extension,
        sizeBytes: stored.sizeBytes,
        visibility,
        flaggedForReview: heuristic.flaggedForReview,
      },
    });

    if (heuristic.flaggedForReview) {
      await logAudit({
        action: 'note_flagged',
        actor: req.user._id,
        targetType: 'Note',
        targetId: note._id,
        department: req.user.department._id,
        req,
        metadata: { reason: heuristic.flagReason },
      });
    }

    return res.status(201).json({ note: note.toSafeResponse(req.user._id) });
  } catch (err) {
    return next(err);
  } finally {
    await safeUnlink(tempPath);
  }
}

async function listNotes(req, res, next) {
  try {
    const filter = buildSearchNotesFilter(req.user, req.query);
    const notes = await Note.find(filter)
      .populate('department', 'code name accentColor')
      .populate('allowedDepartments', 'code name accentColor')
      .populate({
        path: 'owner',
        select: 'name department isDeleted',
        populate: { path: 'department', select: 'code name' },
      })
      .sort({ createdAt: -1 })
      .limit(100);

    return res.json({
      notes: notes.map((n) => n.toSafeResponse(req.user._id)),
    });
  } catch (err) {
    return next(err);
  }
}

async function getNoteById(req, res, next) {
  try {
    const note = await Note.findById(req.params.id)
      .populate('department', 'code name accentColor')
      .populate('allowedDepartments', 'code name accentColor')
      .populate({
        path: 'owner',
        select: 'name department isDeleted',
        populate: { path: 'department', select: 'code name' },
      });

    if (!note || !canViewNote(note, req.user)) {
      return res.status(404).json({ error: 'Note not found' });
    }

    await logAudit({
      action: 'note_viewed',
      actor: req.user._id,
      targetType: 'Note',
      targetId: note._id,
      department: req.user.department._id,
      req,
      metadata: { mode: 'metadata' },
    });

    const watermarkEnabled = await isWatermarkEnabled();
    return res.json({
      note: note.toSafeResponse(req.user._id),
      watermarkEnabled,
    });
  } catch (err) {
    return next(err);
  }
}

async function previewNote(req, res, next) {
  try {
    const note = await Note.findById(req.params.id);
    if (!note || !canViewNote(note, req.user)) {
      return res.status(404).json({ error: 'Note not found' });
    }

    if (note.currentFile.extension !== '.pdf') {
      return res.status(400).json({ error: 'In-browser preview is supported for PDF files only. Use download instead.' });
    }

    const filePath = resolveSafeNotePath(note.currentFile.storedName);
    try {
      await fs.promises.access(filePath, fs.constants.R_OK);
    } catch {
      return res.status(404).json({ error: 'Note file not found' });
    }

    await logAudit({
      action: 'note_viewed',
      actor: req.user._id,
      targetType: 'Note',
      targetId: note._id,
      department: req.user.department._id,
      req,
      metadata: { mode: 'preview' },
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', buildContentDisposition('inline', note.currentFile.originalName));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');

    const stream = fs.createReadStream(filePath);
    stream.on('error', next);
    return stream.pipe(res);
  } catch (err) {
    return next(err);
  }
}

async function downloadNote(req, res, next) {
  try {
    const note = await Note.findById(req.params.id);
    if (!note || !canViewNote(note, req.user)) {
      return res.status(404).json({ error: 'Note not found' });
    }

    const filePath = resolveSafeNotePath(note.currentFile.storedName);
    try {
      await fs.promises.access(filePath, fs.constants.R_OK);
    } catch {
      return res.status(404).json({ error: 'Note file not found' });
    }

    const shouldWatermark =
      note.currentFile.extension === '.pdf' && (await isWatermarkEnabled());

    let watermarkedBuffer = null;
    if (shouldWatermark) {
      try {
        const rawBuffer = await fs.promises.readFile(filePath);
        watermarkedBuffer = await watermarkPdfBuffer(rawBuffer, {
          downloaderName: req.user.name,
          departmentCode: req.user.department?.code || 'DEPT',
        });
      } catch {
        watermarkedBuffer = null;
      }
    }

    await Note.updateOne({ _id: note._id }, { $inc: { downloadCount: 1 } });

    await logAudit({
      action: 'note_downloaded',
      actor: req.user._id,
      targetType: 'Note',
      targetId: note._id,
      department: req.user.department._id,
      req,
      metadata: {
        extension: note.currentFile.extension,
        version: note.currentVersion,
        watermarked: Boolean(watermarkedBuffer),
      },
    });

    res.setHeader('Content-Type', note.currentFile.mimeType);
    res.setHeader(
      'Content-Disposition',
      buildContentDisposition('attachment', note.currentFile.originalName)
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');

    if (watermarkedBuffer) {
      res.setHeader('X-DeptNotes-Watermarked', 'true');
      res.setHeader('Content-Length', watermarkedBuffer.length);
      return res.send(watermarkedBuffer);
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', next);
    return stream.pipe(res);
  } catch (err) {
    return next(err);
  }
}

async function listComments(req, res, next) {
  try {
    const note = await Note.findById(req.params.id);
    if (!note || !canViewNote(note, req.user)) {
      return res.status(404).json({ error: 'Note not found' });
    }

    const comments = await Comment.find({ note: note._id, isDeleted: false })
      .populate({
        path: 'author',
        select: 'name department isDeleted',
        populate: { path: 'department', select: 'code name' },
      })
      .sort({ createdAt: -1 })
      .limit(100);

    return res.json({
      comments: comments.map((c) => c.toSafeResponse(req.user._id)),
    });
  } catch (err) {
    return next(err);
  }
}

async function createComment(req, res, next) {
  try {
    const note = await Note.findById(req.params.id);
    if (!note || !canViewNote(note, req.user)) {
      return res.status(404).json({ error: 'Note not found' });
    }

    const comment = await Comment.create({
      note: note._id,
      author: req.user._id,
      content: req.body.content,
    });

    await comment.populate({
      path: 'author',
      select: 'name department isDeleted',
      populate: { path: 'department', select: 'code name' },
    });

    await logAudit({
      action: 'comment_added',
      actor: req.user._id,
      targetType: 'Note',
      targetId: note._id,
      department: req.user.department._id,
      req,
      metadata: { commentId: String(comment._id) },
    });

    return res.status(201).json({ comment: comment.toSafeResponse(req.user._id) });
  } catch (err) {
    return next(err);
  }
}

async function deleteComment(req, res, next) {
  try {
    const note = await Note.findById(req.params.id);
    if (!note || !canViewNote(note, req.user)) {
      return res.status(404).json({ error: 'Note not found' });
    }

    const comment = await Comment.findOne({
      _id: req.params.commentId,
      note: note._id,
      isDeleted: false,
    });
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    if (!canDeleteComment(comment, note, req.user)) {
      return res.status(403).json({ error: 'Insufficient permissions to delete this comment' });
    }

    comment.isDeleted = true;
    await comment.save();

    await logAudit({
      action: 'comment_deleted',
      actor: req.user._id,
      targetType: 'Note',
      targetId: note._id,
      department: req.user.department._id,
      req,
      metadata: { commentId: String(comment._id) },
    });

    return res.json({ message: 'Comment deleted' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createNote,
  listNotes,
  getNoteById,
  previewNote,
  downloadNote,
  listComments,
  createComment,
  deleteComment,
};
