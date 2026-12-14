const mongoose = require('mongoose');

const ANNOUNCEMENT_STATUSES = ['draft', 'scheduled', 'published', 'expired', 'archived'];
const ANNOUNCEMENT_PRIORITIES = ['normal', 'important'];
const AUDIENCE_SCOPES = ['all', 'selected_departments', 'roles'];

const attachmentSchema = new mongoose.Schema(
  {
    storedName: { type: String, required: true },
    originalName: { type: String, required: true },
    extension: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sha256: { type: String, required: true },
  },
  { _id: false }
);

const announcementSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 150,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 3000,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
      index: true,
    },
    isGlobal: {
      type: Boolean,
      default: false,
      index: true,
    },
    audienceScope: {
      type: String,
      enum: AUDIENCE_SCOPES,
      default: 'all',
      required: true,
    },
    targetDepartments: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Department' }],
      default: [],
    },
    targetRoles: {
      type: [String],
      enum: ['student', 'faculty', 'hod', 'super_admin'],
      default: [],
    },
    targetBatch: {
      type: Number,
      min: 1990,
      max: 2100,
      default: null,
    },
    priority: {
      type: String,
      enum: ANNOUNCEMENT_PRIORITIES,
      default: 'normal',
      index: true,
    },
    pinned: {
      type: Boolean,
      default: false,
      index: true,
    },
    status: {
      type: String,
      enum: ANNOUNCEMENT_STATUSES,
      default: 'published',
      index: true,
    },
    publishAt: {
      type: Date,
      default: null,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    attachment: {
      type: attachmentSchema,
      default: null,
    },
  },
  { timestamps: true }
);

announcementSchema.index({ status: 1, pinned: -1, priority: 1, createdAt: -1 });

announcementSchema.methods.toSafeResponse = function toSafeResponse({
  currentUserId = null,
  isRead = false,
} = {}) {
  const authorObj =
    this.author && typeof this.author === 'object' && this.author._id
      ? {
          id: this.author._id,
          name: this.author.isDeleted ? 'Deleted User' : this.author.name,
          role: this.author.role,
          department: this.author.department,
        }
      : {
          id: this.author || null,
          name: 'Staff',
        };

  return {
    id: this._id,
    title: this.title,
    message: this.message,
    author: authorObj,
    isAuthor:
      Boolean(currentUserId && authorObj.id) && String(authorObj.id) === String(currentUserId),
    department: this.department,
    isGlobal: this.isGlobal,
    audienceScope: this.audienceScope,
    targetDepartments: this.targetDepartments,
    targetRoles: this.targetRoles,
    targetBatch: this.targetBatch,
    priority: this.priority,
    pinned: this.pinned,
    status: this.status,
    publishAt: this.publishAt,
    publishedAt: this.publishedAt,
    expiresAt: this.expiresAt,
    attachment: this.attachment
      ? {
          originalName: this.attachment.originalName,
          extension: this.attachment.extension,
          mimeType: this.attachment.mimeType,
          sizeBytes: this.attachment.sizeBytes,
        }
      : null,
    isRead: Boolean(isRead),
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

announcementSchema.statics.ANNOUNCEMENT_STATUSES = ANNOUNCEMENT_STATUSES;
announcementSchema.statics.ANNOUNCEMENT_PRIORITIES = ANNOUNCEMENT_PRIORITIES;
announcementSchema.statics.AUDIENCE_SCOPES = AUDIENCE_SCOPES;

module.exports = mongoose.model('Announcement', announcementSchema);
