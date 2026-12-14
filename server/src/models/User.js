const mongoose = require('mongoose');
const {
  REGISTER_NUMBER_REGEX,
  maskRegisterNumber,
  canViewFullRegisterNumber,
} = require('../utils/registerNumber');

const USER_ROLES = ['student', 'faculty', 'hod', 'super_admin'];
const USER_STATUSES = ['pending', 'active', 'suspended'];
const LIFECYCLE_STATUSES = ['active', 'graduated', 'suspended', 'removed'];
const REMOVAL_MODES = [
  'deactivate',
  'former_student',
  'transfer_to_department',
  'permanent_delete',
];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
    },
    registerNumber: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      match: REGISTER_NUMBER_REGEX,
    },
    batch: {
      type: Number,
      min: 1990,
      max: 2100,
      default: null,
    },
    expectedGraduationYear: {
      type: Number,
      min: 1990,
      max: 2110,
      default: null,
    },
    currentSemester: {
      type: Number,
      min: 1,
      max: 8,
      default: 1,
    },
    rosterEntry: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentRoster',
      default: null,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      default: 'student',
      required: true,
    },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
    },
    status: {
      type: String,
      enum: USER_STATUSES,
      default: 'pending',
      required: true,
    },
    lifecycleStatus: {
      type: String,
      enum: LIFECYCLE_STATUSES,
      default: 'active',
      required: true,
      index: true,
    },
    removalMode: {
      type: String,
      enum: [...REMOVAL_MODES, null],
      default: null,
    },
    pendingNotesAction: {
      type: String,
      enum: ['delete', 'anonymise', null],
      default: null,
    },
    removedAt: {
      type: Date,
      default: null,
    },
    restoreUntil: {
      type: Date,
      default: null,
      index: true,
    },
    isPermanentlyPurged: {
      type: Boolean,
      default: false,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
    },
    lockUntil: {
      type: Date,
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    anonymizedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

userSchema.index({ department: 1, status: 1 });
userSchema.index({ role: 1, status: 1 });
userSchema.index({ department: 1, batch: 1, lifecycleStatus: 1 });

userSchema.methods.isLocked = function isLocked() {
  return Boolean(this.lockUntil && this.lockUntil.getTime() > Date.now());
};

userSchema.methods.isAccountActive = function isAccountActive() {
  return (
    !this.isDeleted &&
    !this.isPermanentlyPurged &&
    this.status === 'active' &&
    this.lifecycleStatus === 'active'
  );
};

userSchema.methods.toSelfProfile = function toSelfProfile() {
  return {
    id: this._id,
    name: this.name,
    email: this.email || undefined,
    registerNumber: this.registerNumber || undefined,
    registerNumberMasked: this.registerNumber ? maskRegisterNumber(this.registerNumber) : undefined,
    batch: this.batch || undefined,
    expectedGraduationYear: this.expectedGraduationYear || undefined,
    currentSemester: this.currentSemester || undefined,
    role: this.role,
    department: this.department,
    status: this.status,
    lifecycleStatus: this.lifecycleStatus,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

userSchema.methods.toAdminListItem = function toAdminListItem(viewer) {
  const showFull = canViewFullRegisterNumber(this, viewer);
  return {
    _id: this._id,
    id: this._id,
    name: this.name,
    email: this.email || undefined,
    registerNumberMasked: this.registerNumber ? maskRegisterNumber(this.registerNumber) : undefined,
    ...(showFull && this.registerNumber ? { registerNumber: this.registerNumber } : {}),
    batch: this.batch || undefined,
    expectedGraduationYear: this.expectedGraduationYear || undefined,
    currentSemester: this.currentSemester || undefined,
    role: this.role,
    department: this.department,
    status: this.status,
    lifecycleStatus: this.lifecycleStatus,
    removalMode: this.removalMode || undefined,
    removedAt: this.removedAt || undefined,
    restoreUntil: this.restoreUntil || undefined,
    isPermanentlyPurged: Boolean(this.isPermanentlyPurged),
    canRestore: Boolean(
      !this.isPermanentlyPurged &&
        this.lifecycleStatus !== 'active' &&
        this.restoreUntil &&
        this.restoreUntil.getTime() > Date.now()
    ),
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

userSchema.methods.toPublicAuthor = function toPublicAuthor() {
  return {
    id: this._id,
    name: this.isDeleted ? 'Deleted User' : this.name,
    department: this.department,
  };
};

userSchema.statics.USER_ROLES = USER_ROLES;
userSchema.statics.USER_STATUSES = USER_STATUSES;
userSchema.statics.LIFECYCLE_STATUSES = LIFECYCLE_STATUSES;
userSchema.statics.REMOVAL_MODES = REMOVAL_MODES;

module.exports = mongoose.model('User', userSchema);
