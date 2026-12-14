const crypto = require('crypto');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const Note = require('../models/Note');
const Comment = require('../models/Comment');
const StudentRoster = require('../models/StudentRoster');
const RefreshSession = require('../models/RefreshSession');
const AnnouncementRead = require('../models/AnnouncementRead');
const { revokeAllUserSessions } = require('./tokenService');
const { deleteStoredFile } = require('./storageService');
const { logAudit } = require('./auditService');
const { REGISTER_NUMBER_REGEX, maskRegisterNumber } = require('../utils/registerNumber');

const RESTORE_WINDOW_DAYS = 30;
const RESTORE_WINDOW_MS = RESTORE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

function parseRegisterNumbersCsv(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const numbers = [];
  for (const line of lines) {
    const firstCol = line.split(',')[0].trim().replace(/^["']|["']$/g, '');
    if (REGISTER_NUMBER_REGEX.test(firstCol)) {
      numbers.push(firstCol);
    }
  }
  return [...new Set(numbers)];
}

async function resolveTargetStudents({ studentIds = [], batch, departmentId, csvNumbers = [] }, actor) {
  const isHod = actor.role === 'hod';
  const hodDeptId = String(actor.department?._id || actor.department);

  if (isHod && departmentId && String(departmentId) !== hodDeptId) {
    const err = new Error('Department admins can only manage students in their own department');
    err.statusCode = 403;
    throw err;
  }

  let matchedUsers = [];

  if (studentIds.length > 0) {
    const rawUsers = await User.find({ _id: { $in: studentIds }, isDeleted: false }).populate(
      'department',
      'code name accentColor'
    );
    for (const u of rawUsers) {
      if (u.role !== 'student') {
        const err = new Error('Super Admin, HOD, and Faculty accounts cannot be removed by this tool');
        err.statusCode = 403;
        throw err;
      }
      if (isHod && String(u.department?._id || u.department) !== hodDeptId) {
        const err = new Error('Department admins cannot modify students from another department');
        err.statusCode = 403;
        throw err;
      }
    }
    matchedUsers = rawUsers;
  } else if (csvNumbers.length > 0) {
    const rawUsers = await User.find({
      registerNumber: { $in: csvNumbers },
      isDeleted: false,
    }).populate('department', 'code name accentColor');

    for (const u of rawUsers) {
      if (u.role !== 'student') {
        const err = new Error('Super Admin, HOD, and Faculty accounts cannot be removed by this tool');
        err.statusCode = 403;
        throw err;
      }
    }

    if (isHod) {
      const crossDept = rawUsers.some(
        (u) => String(u.department?._id || u.department) !== hodDeptId
      );
      if (crossDept) {
        const err = new Error('CSV contains students outside your department');
        err.statusCode = 403;
        throw err;
      }
    }
    matchedUsers = rawUsers;
  } else if (batch !== undefined) {
    const filter = {
      role: 'student',
      batch: Number(batch),
      isDeleted: false,
      isPermanentlyPurged: false,
    };
    if (isHod) {
      filter.department = actor.department._id;
    } else if (departmentId) {
      filter.department = departmentId;
    }
    matchedUsers = await User.find(filter).populate('department', 'code name accentColor');
  }

  return matchedUsers;
}

async function applyStudentLifecycleAction({
  students,
  targetLifecycle,
  removalMode,
  notesAction = 'anonymise',
  actor,
  req,
}) {
  const now = new Date();
  const restoreUntil = new Date(now.getTime() + RESTORE_WINDOW_MS);

  let affectedNotesCount = 0;

  for (const student of students) {
    const deptCode = student.department?.code || 'DEPT';

    student.lifecycleStatus = targetLifecycle;
    student.status = 'suspended';
    student.removalMode = removalMode;
    student.pendingNotesAction = removalMode === 'permanent_delete' ? notesAction : null;
    student.removedAt = now;
    student.restoreUntil = restoreUntil;
    await student.save();

    // Revoke all refresh tokens immediately; requireAuth checks lifecycleStatus on every request
    await revokeAllUserSessions(student._id);

    if (removalMode === 'former_student') {
      const res = await Note.updateMany(
        { owner: student._id },
        {
          $set: {
            formerOwner: student._id,
            owner: null,
            ownerDisplayName: 'Former student',
          },
        }
      );
      affectedNotesCount += res.modifiedCount || 0;
    } else if (removalMode === 'transfer_to_department') {
      const res1 = await Note.updateMany(
        { owner: student._id, visibility: 'private' },
        {
          $set: {
            formerOwner: student._id,
            owner: null,
            transferredToDepartment: student.department?._id || student.department,
            ownerDisplayName: `${deptCode} Department`,
            visibility: 'department',
          },
        }
      );
      const res2 = await Note.updateMany(
        { owner: student._id, visibility: { $ne: 'private' } },
        {
          $set: {
            formerOwner: student._id,
            owner: null,
            transferredToDepartment: student.department?._id || student.department,
            ownerDisplayName: `${deptCode} Department`,
          },
        }
      );
      affectedNotesCount += (res1.modifiedCount || 0) + (res2.modifiedCount || 0);
    } else if (removalMode === 'permanent_delete') {
      if (notesAction === 'anonymise') {
        const res = await Note.updateMany(
          { owner: student._id },
          {
            $set: {
              formerOwner: student._id,
              owner: null,
              ownerDisplayName: 'Deleted User',
            },
          }
        );
        affectedNotesCount += res.modifiedCount || 0;
      } else {
        const res = await Note.updateMany(
          { owner: student._id },
          {
            $set: {
              formerOwner: student._id,
              isRemoved: true,
            },
          }
        );
        affectedNotesCount += res.modifiedCount || 0;
      }
    }

    await logAudit({
      action: 'student_lifecycle_updated',
      actor: actor._id,
      targetType: 'User',
      targetId: student._id,
      department: student.department?._id || student.department,
      req,
      metadata: {
        targetLifecycle,
        removalMode,
        notesAction: removalMode === 'permanent_delete' ? notesAction : undefined,
        registerNumberMasked: student.registerNumber
          ? maskRegisterNumber(student.registerNumber)
          : undefined,
      },
    });
  }

  return {
    affectedUsersCount: students.length,
    affectedNotesCount,
    restoreUntil,
  };
}

async function restoreStudentAccount(student, actor, req) {
  if (student.isPermanentlyPurged || student.isDeleted) {
    const err = new Error('Student account has already been permanently purged and cannot be restored');
    err.statusCode = 400;
    throw err;
  }

  if (student.lifecycleStatus === 'active' && student.status === 'active') {
    const err = new Error('Student account is already active');
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  if (!student.restoreUntil || student.restoreUntil.getTime() <= now.getTime()) {
    const err = new Error('The 30-day restore window has expired for this account');
    err.statusCode = 400;
    throw err;
  }

  student.status = 'active';
  student.lifecycleStatus = 'active';
  student.removalMode = null;
  student.pendingNotesAction = null;
  student.removedAt = null;
  student.restoreUntil = null;
  student.failedLoginAttempts = 0;
  student.lockUntil = null;
  await student.save();

  await Note.updateMany(
    { formerOwner: student._id },
    {
      $set: {
        owner: student._id,
        formerOwner: null,
        ownerDisplayName: student.name,
        transferredToDepartment: null,
        isRemoved: false,
      },
    }
  );

  await logAudit({
    action: 'student_restored',
    actor: actor._id,
    targetType: 'User',
    targetId: student._id,
    department: student.department?._id || student.department,
    req,
    metadata: {
      registerNumberMasked: student.registerNumber
        ? maskRegisterNumber(student.registerNumber)
        : undefined,
    },
  });

  return student;
}

async function runStudentLifecycleCleanup(now = new Date()) {
  const expiredUsers = await User.find({
    role: 'student',
    removalMode: 'permanent_delete',
    isPermanentlyPurged: false,
    restoreUntil: { $ne: null, $lte: now },
  });

  let purgedUsersCount = 0;
  let purgedNotesCount = 0;

  for (const u of expiredUsers) {
    const noteFilter = { $or: [{ owner: u._id }, { formerOwner: u._id }] };

    if (u.pendingNotesAction === 'delete') {
      const notes = await Note.find(noteFilter);
      for (const n of notes) {
        if (n.currentFile?.storedName) {
          await deleteStoredFile(n.currentFile.storedName);
        }
        if (Array.isArray(n.versionHistory)) {
          for (const ver of n.versionHistory) {
            if (ver.storedName) {
              await deleteStoredFile(ver.storedName);
            }
          }
        }
        await Comment.deleteMany({ note: n._id });
      }
      const delRes = await Note.deleteMany(noteFilter);
      purgedNotesCount += delRes.deletedCount || 0;
    } else {
      await Note.updateMany(noteFilter, {
        $set: {
          owner: null,
          formerOwner: null,
          ownerDisplayName: 'Deleted User',
        },
      });
    }

    await RefreshSession.deleteMany({ user: u._id });
    await AnnouncementRead.deleteMany({ user: u._id });
    await StudentRoster.updateMany({ claimedBy: u._id }, { $set: { claimedBy: null } });

    const randomSecret = crypto.randomBytes(32).toString('hex');
    const wipedHash = await bcrypt.hash(randomSecret, 4);

    await User.updateOne(
      { _id: u._id },
      {
        $set: {
          name: 'Deleted User',
          passwordHash: wipedHash,
          batch: null,
          expectedGraduationYear: null,
          rosterEntry: null,
          status: 'suspended',
          lifecycleStatus: 'removed',
          isDeleted: true,
          isPermanentlyPurged: true,
          anonymizedAt: now,
        },
        $unset: {
          email: '',
          registerNumber: '',
        },
      }
    );

    await logAudit({
      action: 'student_permanently_purged',
      targetType: 'User',
      targetId: u._id,
      department: u.department,
      metadata: { notesAction: u.pendingNotesAction },
    });

    purgedUsersCount += 1;
  }

  return { purgedUsersCount, purgedNotesCount };
}

module.exports = {
  RESTORE_WINDOW_DAYS,
  parseRegisterNumbersCsv,
  resolveTargetStudents,
  applyStudentLifecycleAction,
  restoreStudentAccount,
  runStudentLifecycleCleanup,
};
