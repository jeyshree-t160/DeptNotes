const express = require('express');
const multer = require('multer');
const adminController = require('../controllers/adminController');
const rosterController = require('../controllers/rosterController');
const lifecycleController = require('../controllers/lifecycleController');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { rosterLimiter } = require('../middleware/rateLimiters');
const { sanitizeRequest } = require('../middleware/sanitize');
const { validate } = require('../middleware/validate');
const {
  userIdParamSchema,
  listUsersQuerySchema,
  updateUserStatusSchema,
  updateSettingsSchema,
} = require('../validators/adminSchemas');
const {
  rosterIdParamSchema,
  listRosterQuerySchema,
  createRosterEntrySchema,
  importRosterCsvSchema,
} = require('../validators/rosterSchemas');
const {
  studentIdParamSchema,
  listStudentsQuerySchema,
  previewLifecycleActionSchema,
  bulkLifecycleActionSchema,
  promoteBatchSchema,
} = require('../validators/lifecycleSchemas');

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      const err = new Error('Only .csv files are accepted for roster import');
      err.statusCode = 400;
      return cb(err);
    }
    return cb(null, true);
  },
}).single('file');

const router = express.Router();

router.use(requireAuth, requireRole('hod', 'super_admin'));

router.get('/users', validate({ query: listUsersQuerySchema }), adminController.listUsers);
router.patch(
  '/users/:id/status',
  validate({ params: userIdParamSchema, body: updateUserStatusSchema }),
  adminController.updateUserStatus
);

router.get('/settings', adminController.getSettings);
router.patch(
  '/settings',
  requireRole('super_admin'),
  validate({ body: updateSettingsSchema }),
  adminController.updateSettings
);

router.get('/roster', rosterLimiter, validate({ query: listRosterQuerySchema }), rosterController.listRoster);
router.post('/roster', rosterLimiter, validate({ body: createRosterEntrySchema }), rosterController.createRosterEntry);
router.post(
  '/roster/import',
  rosterLimiter,
  csvUpload,
  sanitizeRequest,
  validate({ body: importRosterCsvSchema }),
  rosterController.importRosterCsv
);
router.delete('/roster/:id', rosterLimiter, validate({ params: rosterIdParamSchema }), rosterController.deleteRosterEntry);

// Student Lifecycle Management
router.get(
  '/students',
  validate({ query: listStudentsQuerySchema }),
  lifecycleController.listStudents
);
router.get(
  '/students/export',
  validate({ query: listStudentsQuerySchema }),
  lifecycleController.exportStudentsCsv
);
router.post(
  '/students/preview-action',
  csvUpload,
  sanitizeRequest,
  validate({ body: previewLifecycleActionSchema }),
  lifecycleController.previewLifecycleAction
);
router.post(
  '/students/bulk-action',
  csvUpload,
  sanitizeRequest,
  validate({ body: bulkLifecycleActionSchema }),
  lifecycleController.bulkLifecycleAction
);
router.post(
  '/students/promote-batch',
  validate({ body: promoteBatchSchema }),
  lifecycleController.promoteBatch
);
router.post(
  '/students/:id/restore',
  validate({ params: studentIdParamSchema }),
  lifecycleController.restoreStudent
);
router.post(
  '/students/cleanup',
  requireRole('super_admin'),
  lifecycleController.runCleanup
);

module.exports = router;
