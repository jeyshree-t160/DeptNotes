const express = require('express');
const announcementController = require('../controllers/announcementController');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { uploadLimiter } = require('../middleware/rateLimiters');
const { uploadSingleDocument } = require('../middleware/upload');
const { sanitizeRequest } = require('../middleware/sanitize');
const { validate } = require('../middleware/validate');
const {
  announcementIdParamSchema,
  listAnnouncementsQuerySchema,
  createAnnouncementSchema,
  updateAnnouncementSchema,
} = require('../validators/announcementSchemas');

const router = express.Router();

router.use(requireAuth);

router.get(
  '/',
  validate({ query: listAnnouncementsQuerySchema }),
  announcementController.listAnnouncements
);
router.get('/unread-count', announcementController.getUnreadCount);
router.post('/read-all', announcementController.markAllAsRead);

router.post(
  '/',
  requireRole('faculty', 'hod', 'super_admin'),
  uploadLimiter,
  uploadSingleDocument,
  sanitizeRequest,
  validate({ body: createAnnouncementSchema }),
  announcementController.createAnnouncement
);

router.get(
  '/:id',
  validate({ params: announcementIdParamSchema }),
  announcementController.getAnnouncementById
);
router.post(
  '/:id/read',
  validate({ params: announcementIdParamSchema }),
  announcementController.markAsRead
);
router.get(
  '/:id/attachment',
  validate({ params: announcementIdParamSchema }),
  announcementController.downloadAttachment
);
router.patch(
  '/:id',
  requireRole('faculty', 'hod', 'super_admin'),
  validate({ params: announcementIdParamSchema, body: updateAnnouncementSchema }),
  announcementController.updateAnnouncement
);
router.delete(
  '/:id',
  requireRole('faculty', 'hod', 'super_admin'),
  validate({ params: announcementIdParamSchema }),
  announcementController.deleteAnnouncement
);

module.exports = router;
