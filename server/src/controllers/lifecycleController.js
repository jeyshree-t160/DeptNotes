const User = require('../models/User');
const Note = require('../models/Note');
const {
  parseRegisterNumbersCsv,
  resolveTargetStudents,
  applyStudentLifecycleAction,
  restoreStudentAccount,
  runStudentLifecycleCleanup,
} = require('../services/lifecycleService');
const { logAudit } = require('../services/auditService');
const { maskRegisterNumber } = require('../utils/registerNumber');

function csvSafeCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

async function listStudents(req, res, next) {
  try {
    const filter = { role: 'student', isDeleted: false };

    if (req.user.role === 'hod') {
      filter.department = req.user.department._id;
    } else if (req.query.departmentId) {
      filter.department = req.query.departmentId;
    }

    if (req.query.batch) {
      filter.batch = Number(req.query.batch);
    }

    if (req.query.lifecycleStatus && req.query.lifecycleStatus !== 'all') {
      filter.lifecycleStatus = req.query.lifecycleStatus;
    }

    if (req.query.q) {
      const escaped = req.query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(escaped, 'i');
      filter.$or = [{ name: rx }, { registerNumber: rx }];
    }

    const students = await User.find(filter)
      .select(
        'name registerNumber batch expectedGraduationYear currentSemester role department status lifecycleStatus removalMode removedAt restoreUntil isPermanentlyPurged createdAt updatedAt'
      )
      .populate('department', 'code name accentColor')
      .sort({ batch: -1, name: 1 })
      .limit(500);

    const ids = students.map((s) => s._id);
    const noteCounts = await Note.aggregate([
      { $match: { $or: [{ owner: { $in: ids } }, { formerOwner: { $in: ids } }] } },
      {
        $group: {
          _id: { $ifNull: ['$owner', '$formerOwner'] },
          count: { $sum: 1 },
        },
      },
    ]);
    const countMap = new Map(noteCounts.map((r) => [String(r._id), r.count]));

    return res.json({
      students: students.map((s) => ({
        ...s.toAdminListItem(req.user),
        notesCount: countMap.get(String(s._id)) || 0,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

async function previewLifecycleAction(req, res, next) {
  try {
    const rawCsv = req.file ? req.file.buffer.toString('utf8') : req.body.csvText;
    const csvNumbers = rawCsv ? parseRegisterNumbersCsv(rawCsv) : [];

    const students = await resolveTargetStudents(
      {
        studentIds: req.body.studentIds,
        batch: req.body.batch,
        departmentId: req.body.departmentId,
        csvNumbers,
      },
      req.user
    );

    const ids = students.map((s) => s._id);
    const affectedNotesCount =
      ids.length > 0 ? await Note.countDocuments({ owner: { $in: ids } }) : 0;

    return res.json({
      affectedUsersCount: students.length,
      affectedNotesCount,
      students: students.slice(0, 50).map((s) => s.toAdminListItem(req.user)),
    });
  } catch (err) {
    return next(err);
  }
}

async function bulkLifecycleAction(req, res, next) {
  try {
    const rawCsv = req.file ? req.file.buffer.toString('utf8') : req.body.csvText;
    const csvNumbers = rawCsv ? parseRegisterNumbersCsv(rawCsv) : [];

    const students = await resolveTargetStudents(
      {
        studentIds: req.body.studentIds,
        batch: req.body.batch,
        departmentId: req.body.departmentId,
        csvNumbers,
      },
      req.user
    );

    if (students.length === 0) {
      return res.status(404).json({ error: 'No matching student accounts found in your scope' });
    }

    const { targetLifecycle, removalMode, notesAction, confirmationText } = req.body;
    const requiresConfirm =
      removalMode !== 'deactivate' || targetLifecycle === 'removed' || students.length > 1;

    if (requiresConfirm && confirmationText !== 'CONFIRM') {
      return res.status(400).json({
        error: 'Type CONFIRM to execute this destructive or bulk student lifecycle action',
      });
    }

    const result = await applyStudentLifecycleAction({
      students,
      targetLifecycle,
      removalMode,
      notesAction,
      actor: req.user,
      req,
    });

    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function promoteBatch(req, res, next) {
  try {
    const { batch, departmentId, incrementSemesters } = req.body;
    const isHod = req.user.role === 'hod';

    if (isHod && departmentId && String(departmentId) !== String(req.user.department._id)) {
      return res.status(403).json({
        error: 'Department admins can only promote batches in their own department',
      });
    }

    const filter = {
      role: 'student',
      batch: Number(batch),
      lifecycleStatus: 'active',
      status: 'active',
      isDeleted: false,
    };
    if (isHod) {
      filter.department = req.user.department._id;
    } else if (departmentId) {
      filter.department = departmentId;
    }

    const students = await User.find(filter);
    let updatedCount = 0;

    for (const stu of students) {
      const nextSem = Math.min(8, (stu.currentSemester || 1) + incrementSemesters);
      if (nextSem !== stu.currentSemester) {
        stu.currentSemester = nextSem;
        await stu.save();
        updatedCount += 1;
      }
    }

    await logAudit({
      action: 'batch_promoted',
      actor: req.user._id,
      targetType: 'Batch',
      targetId: String(batch),
      department: isHod ? req.user.department._id : departmentId || null,
      req,
      metadata: { batch, incrementSemesters, matchedCount: students.length, updatedCount },
    });

    return res.json({ matchedCount: students.length, updatedCount });
  } catch (err) {
    return next(err);
  }
}

async function exportStudentsCsv(req, res, next) {
  try {
    const filter = { role: 'student', isDeleted: false };

    if (req.user.role === 'hod') {
      filter.department = req.user.department._id;
    } else if (req.query.departmentId) {
      filter.department = req.query.departmentId;
    }
    if (req.query.batch) {
      filter.batch = Number(req.query.batch);
    }
    if (req.query.lifecycleStatus && req.query.lifecycleStatus !== 'all') {
      filter.lifecycleStatus = req.query.lifecycleStatus;
    }

    const students = await User.find(filter)
      .select(
        'name registerNumber department batch expectedGraduationYear currentSemester lifecycleStatus status'
      )
      .populate('department', 'code')
      .sort({ batch: -1, name: 1 })
      .limit(2000)
      .lean();

    const header = [
      'name',
      'registerNumberMasked',
      'department',
      'batch',
      'expectedGraduationYear',
      'currentSemester',
      'lifecycleStatus',
      'status',
    ].join(',');

    const rows = students.map((s) =>
      [
        csvSafeCell(s.name),
        csvSafeCell(s.registerNumber ? maskRegisterNumber(s.registerNumber) : ''),
        csvSafeCell(s.department?.code || ''),
        csvSafeCell(s.batch || ''),
        csvSafeCell(s.expectedGraduationYear || ''),
        csvSafeCell(s.currentSemester || 1),
        csvSafeCell(s.lifecycleStatus || 'active'),
        csvSafeCell(s.status || 'active'),
      ].join(',')
    );

    await logAudit({
      action: 'students_exported',
      actor: req.user._id,
      targetType: 'User',
      department: req.user.department._id,
      req,
      metadata: { count: students.length },
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="students-export.csv"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send([header, ...rows].join('\n'));
  } catch (err) {
    return next(err);
  }
}

async function restoreStudent(req, res, next) {
  try {
    const student = await User.findById(req.params.id).populate(
      'department',
      'code name accentColor'
    );
    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    if (student.role !== 'student') {
      return res.status(403).json({ error: 'Only student accounts can be restored with this endpoint' });
    }

    if (
      req.user.role === 'hod' &&
      String(student.department?._id || student.department) !== String(req.user.department._id)
    ) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const restored = await restoreStudentAccount(student, req.user, req);
    return res.json({ student: restored.toAdminListItem(req.user) });
  } catch (err) {
    return next(err);
  }
}

async function runCleanup(_req, res, next) {
  try {
    const summary = await runStudentLifecycleCleanup(new Date());
    return res.json(summary);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listStudents,
  previewLifecycleAction,
  bulkLifecycleAction,
  promoteBatch,
  exportStudentsCsv,
  restoreStudent,
  runCleanup,
};
