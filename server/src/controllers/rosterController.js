const StudentRoster = require('../models/StudentRoster');
const Department = require('../models/Department');
const { logAudit } = require('../services/auditService');
const {
  REGISTER_NUMBER_REGEX,
  maskRegisterNumber,
  canViewFullRegisterNumber,
} = require('../utils/registerNumber');

function formatRosterEntry(entry, viewer) {
  const showFull = canViewFullRegisterNumber(
    { _id: entry.claimedBy, department: entry.department },
    viewer
  );
  return {
    id: entry._id,
    registerNumberMasked: maskRegisterNumber(entry.registerNumber),
    ...(showFull ? { registerNumber: entry.registerNumber } : {}),
    name: entry.name,
    department: entry.department,
    batch: entry.batch,
    claimed: Boolean(entry.claimedBy),
    createdAt: entry.createdAt,
  };
}

function parseCsvLines(rawCsv) {
  const lines = String(rawCsv || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const firstCols = lines[0].split(',').map((c) => c.trim().toLowerCase());
  const hasHeader =
    firstCols.includes('registernumber') ||
    firstCols.includes('register_number') ||
    firstCols.includes('name');

  const dataLines = hasHeader ? lines.slice(1) : lines;
  return dataLines.map((line, index) => {
    const parts = line.split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
    return {
      rowNumber: hasHeader ? index + 2 : index + 1,
      registerNumber: parts[0] || '',
      name: parts[1] || '',
      departmentRef: parts[2] || '',
      batchRaw: parts[3] || '',
    };
  });
}

async function listRoster(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === 'hod') {
      filter.department = req.user.department._id;
    } else if (req.query.departmentId) {
      filter.department = req.query.departmentId;
    }

    if (req.query.batch) {
      filter.batch = Number(req.query.batch);
    }

    if (req.query.claimed === 'true') {
      filter.claimedBy = { $ne: null };
    } else if (req.query.claimed === 'false') {
      filter.claimedBy = null;
    }

    if (req.query.q) {
      const escaped = req.query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(escaped, 'i');
      filter.$or = [{ name: rx }, { registerNumber: rx }];
    }

    const entries = await StudentRoster.find(filter)
      .populate('department', 'code name accentColor')
      .sort({ batch: -1, createdAt: -1 })
      .limit(500);

    return res.json({
      entries: entries.map((e) => formatRosterEntry(e, req.user)),
    });
  } catch (err) {
    return next(err);
  }
}

async function createRosterEntry(req, res, next) {
  try {
    const { registerNumber, name, departmentId, batch } = req.body;

    let targetDeptId = departmentId || req.user.department._id;
    if (req.user.role === 'hod') {
      if (departmentId && String(departmentId) !== String(req.user.department._id)) {
        return res.status(403).json({
          error: 'Department admins can only manage roster entries for their own department',
        });
      }
      targetDeptId = req.user.department._id;
    }

    const dept = await Department.findOne({ _id: targetDeptId, isActive: true });
    if (!dept) {
      return res.status(400).json({ error: 'Selected department does not exist or is inactive' });
    }

    const existing = await StudentRoster.findOne({ registerNumber });
    if (existing) {
      return res.status(409).json({ error: 'Register number already exists in the roster' });
    }

    const entry = await StudentRoster.create({
      registerNumber,
      name,
      department: dept._id,
      batch,
      addedBy: req.user._id,
    });

    await entry.populate('department', 'code name accentColor');

    await logAudit({
      action: 'roster_entry_added',
      actor: req.user._id,
      targetType: 'StudentRoster',
      targetId: entry._id,
      department: dept._id,
      req,
      metadata: {
        registerNumberMasked: maskRegisterNumber(registerNumber),
        batch,
      },
    });

    return res.status(201).json({ entry: formatRosterEntry(entry, req.user) });
  } catch (err) {
    return next(err);
  }
}

async function importRosterCsv(req, res, next) {
  try {
    const rawCsv = req.file ? req.file.buffer.toString('utf8') : req.body?.csvText;
    if (!rawCsv || !rawCsv.trim()) {
      return res.status(400).json({ error: 'Provide a CSV file or CSV text to import' });
    }

    const rows = parseCsvLines(rawCsv);
    if (rows.length === 0) {
      return res.status(400).json({ error: 'CSV contains no data rows' });
    }
    if (rows.length > 2000) {
      return res.status(400).json({ error: 'CSV import is limited to 2000 rows per batch' });
    }

    const departments = await Department.find({ isActive: true }).lean();
    const deptByCode = new Map(departments.map((d) => [d.code.toUpperCase(), d]));
    const deptById = new Map(departments.map((d) => [String(d._id), d]));

    let importedCount = 0;
    let duplicateCount = 0;
    const errors = [];

    for (const row of rows) {
      const reg = row.registerNumber;
      const masked = REGISTER_NUMBER_REGEX.test(reg) ? maskRegisterNumber(reg) : `Row ${row.rowNumber}`;

      if (!REGISTER_NUMBER_REGEX.test(reg)) {
        errors.push({ row: row.rowNumber, reason: 'Register number must be exactly 16 digits' });
        continue;
      }

      if (!row.name || row.name.length < 2 || row.name.length > 80) {
        errors.push({ row: row.rowNumber, ref: masked, reason: 'Name must be 2 to 80 characters' });
        continue;
      }

      const batchNum = Number(row.batchRaw);
      if (!Number.isInteger(batchNum) || batchNum < 1990 || batchNum > 2100) {
        errors.push({ row: row.rowNumber, ref: masked, reason: 'Batch must be a valid admission year (1990-2100)' });
        continue;
      }

      const resolvedDept =
        deptByCode.get(row.departmentRef.toUpperCase()) || deptById.get(row.departmentRef);
      if (!resolvedDept) {
        errors.push({ row: row.rowNumber, ref: masked, reason: 'Unknown or inactive department' });
        continue;
      }

      if (
        req.user.role === 'hod' &&
        String(resolvedDept._id) !== String(req.user.department._id)
      ) {
        errors.push({
          row: row.rowNumber,
          ref: masked,
          reason: 'Department admins can only import students for their own department',
        });
        continue;
      }

      const existing = await StudentRoster.findOne({ registerNumber: reg }).select('_id');
      if (existing) {
        duplicateCount += 1;
        continue;
      }

      await StudentRoster.create({
        registerNumber: reg,
        name: row.name,
        department: resolvedDept._id,
        batch: batchNum,
        addedBy: req.user._id,
      });
      importedCount += 1;
    }

    await logAudit({
      action: 'roster_imported',
      actor: req.user._id,
      targetType: 'StudentRoster',
      department: req.user.department._id,
      req,
      metadata: {
        totalRows: rows.length,
        importedCount,
        duplicateCount,
        errorCount: errors.length,
      },
    });

    return res.status(200).json({
      importedCount,
      duplicateCount,
      errorCount: errors.length,
      errors: errors.slice(0, 50),
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteRosterEntry(req, res, next) {
  try {
    const entry = await StudentRoster.findById(req.params.id);
    if (!entry) {
      return res.status(404).json({ error: 'Roster entry not found' });
    }

    if (
      req.user.role === 'hod' &&
      String(entry.department) !== String(req.user.department._id)
    ) {
      return res.status(404).json({ error: 'Roster entry not found' });
    }

    await StudentRoster.deleteOne({ _id: entry._id });

    await logAudit({
      action: 'roster_entry_deleted',
      actor: req.user._id,
      targetType: 'StudentRoster',
      targetId: entry._id,
      department: entry.department,
      req,
      metadata: { registerNumberMasked: maskRegisterNumber(entry.registerNumber) },
    });

    return res.json({ message: 'Roster entry removed' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listRoster,
  createRosterEntry,
  importRosterCsv,
  deleteRosterEntry,
};
