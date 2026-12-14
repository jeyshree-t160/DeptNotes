const mongoose = require('mongoose');

const VISIBILITY_LEVELS = ['private', 'department', 'selected_departments', 'all_departments'];
const REVIEW_STATUSES = ['clean', 'flagged', 'approved', 'removed'];

const fileMetadataSchema = new mongoose.Schema(
  {
    storedName: { type: String, required: true },
    originalName: { type: String, required: true },
    extension: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sha256: { type: String, required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const versionHistorySchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    storedName: { type: String, required: true },
    originalName: { type: String, required: true },
    extension: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sha256: { type: String, required: true },
    uploadedAt: { type: Date, required: true },
    replacedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: false }
);

const noteSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 150,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    semester: {
      type: Number,
      required: true,
      min: 1,
      max: 8,
    },
    tags: {
      type: [String],
      default: [],
    },
    visibility: {
      type: String,
      enum: VISIBILITY_LEVELS,
      default: 'department',
      required: true,
      index: true,
    },
    allowedDepartments: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Department' }],
      default: [],
    },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
      index: true,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    formerOwner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    ownerDisplayName: {
      type: String,
      default: '',
    },
    transferredToDepartment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
    },
    currentFile: {
      type: fileMetadataSchema,
      required: true,
    },
    currentVersion: {
      type: Number,
      default: 1,
    },
    versionHistory: {
      type: [versionHistorySchema],
      default: [],
    },
    downloadCount: {
      type: Number,
      default: 0,
    },
    flaggedForReview: {
      type: Boolean,
      default: false,
      index: true,
    },
    flagReason: {
      type: String,
      default: '',
    },
    reviewStatus: {
      type: String,
      enum: REVIEW_STATUSES,
      default: 'clean',
    },
    isRemoved: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

noteSchema.index({ title: 'text', subject: 'text', tags: 'text', description: 'text' });
noteSchema.index({ department: 1, visibility: 1, semester: 1, isRemoved: 1 });

noteSchema.methods.toSafeResponse = function toSafeResponse(currentUserId = null) {
  const ownerObj =
    this.owner && typeof this.owner === 'object' && this.owner._id
      ? {
          id: this.owner._id,
          name: this.owner.isDeleted ? 'Deleted User' : this.owner.name,
          department: this.owner.department,
        }
      : {
          id: null,
          name: this.ownerDisplayName || 'Deleted User',
        };

  const isOwner =
    Boolean(currentUserId && ownerObj.id) && String(ownerObj.id) === String(currentUserId);

  return {
    id: this._id,
    title: this.title,
    description: this.description,
    subject: this.subject,
    semester: this.semester,
    tags: this.tags,
    visibility: this.visibility,
    allowedDepartments: this.allowedDepartments,
    department: this.department,
    owner: ownerObj,
    isOwner,
    file: {
      originalName: this.currentFile.originalName,
      extension: this.currentFile.extension,
      mimeType: this.currentFile.mimeType,
      sizeBytes: this.currentFile.sizeBytes,
      uploadedAt: this.currentFile.uploadedAt,
      canPreviewInBrowser: this.currentFile.extension === '.pdf',
    },
    currentVersion: this.currentVersion,
    versionCount: (this.versionHistory?.length || 0) + 1,
    downloadCount: this.downloadCount,
    flaggedForReview: this.flaggedForReview,
    flagReason: this.flagReason,
    reviewStatus: this.reviewStatus,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

noteSchema.statics.VISIBILITY_LEVELS = VISIBILITY_LEVELS;
noteSchema.statics.REVIEW_STATUSES = REVIEW_STATUSES;

module.exports = mongoose.model('Note', noteSchema);
