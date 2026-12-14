const mongoose = require('mongoose');
const { REGISTER_NUMBER_REGEX } = require('../utils/registerNumber');

const studentRosterSchema = new mongoose.Schema(
  {
    registerNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      match: REGISTER_NUMBER_REGEX,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
      index: true,
    },
    batch: {
      type: Number,
      required: true,
      min: 1990,
      max: 2100,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    claimedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

studentRosterSchema.index({ department: 1, batch: 1 });

module.exports = mongoose.model('StudentRoster', studentRosterSchema);
