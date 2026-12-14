const mongoose = require('mongoose');

const AUDIT_ACTIONS = [
  'register',
  'login',
  'login_failed',
  'login_locked',
  'token_refreshed',
  'token_reuse_detected',
  'logout',
  'password_changed',
  'user_approved',
  'user_suspended',
  'user_role_updated',
  'account_deleted',
  'department_created',
  'department_updated',
  'note_uploaded',
  'note_viewed',
  'note_downloaded',
  'note_edited',
  'note_version_replaced',
  'note_deleted',
  'note_flagged',
  'note_reviewed',
  'note_reported',
  'report_resolved',
  'comment_added',
  'comment_deleted',
  'settings_updated',
  'roster_entry_added',
  'roster_imported',
  'roster_entry_deleted',
  'announcement_created',
  'announcement_updated',
  'announcement_published',
  'announcement_unpublished',
  'announcement_archived',
  'announcement_deleted',
  'announcement_attachment_downloaded',
  'student_lifecycle_updated',
  'student_restored',
  'student_permanently_purged',
  'batch_promoted',
  'students_exported',
];

const auditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: AUDIT_ACTIONS,
      required: true,
      index: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    targetType: {
      type: String,
      default: '',
    },
    targetId: {
      type: String,
      default: '',
    },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
      index: true,
    },
    ip: {
      type: String,
      default: '',
    },
    userAgent: {
      type: String,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

auditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
