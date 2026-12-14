const mongoose = require('mongoose');

const commentSchema = new mongoose.Schema(
  {
    note: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Note',
      required: true,
      index: true,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 1000,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

commentSchema.index({ note: 1, createdAt: -1 });

commentSchema.methods.toSafeResponse = function toSafeResponse(currentUserId = null) {
  const authorObj =
    this.author && typeof this.author === 'object' && this.author._id
      ? {
          id: this.author._id,
          name: this.author.isDeleted ? 'Deleted User' : this.author.name,
          department: this.author.department,
        }
      : {
          id: this.author || null,
          name: 'User',
        };

  return {
    id: this._id,
    note: this.note,
    content: this.content,
    author: authorObj,
    isOwner: Boolean(currentUserId && authorObj.id) && String(authorObj.id) === String(currentUserId),
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('Comment', commentSchema);
