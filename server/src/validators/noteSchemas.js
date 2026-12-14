const { z } = require('zod');
const { objectIdSchema } = require('./authSchemas');

function parseTagsInput(raw) {
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
        }
      } catch {
        // Fallback to comma split
      }
    }
    return trimmed
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

function parseIdArrayInput(raw) {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
      } catch {
        // Fallback to comma split
      }
    }
    return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

const noteIdParamSchema = z.object({
  id: objectIdSchema,
});

const commentParamSchema = z.object({
  id: objectIdSchema,
  commentId: objectIdSchema,
});

const listNotesQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  departmentId: objectIdSchema.optional(),
  subject: z.string().trim().max(100).optional(),
  semester: z.coerce.number().int().min(1).max(8).optional(),
  extension: z
    .enum(['all', 'pdf', 'ppt', 'doc', '.pdf', '.ppt', '.pptx', '.doc', '.docx'])
    .optional(),
});

const createNoteSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
    description: z.string().trim().max(2000).optional().default(''),
    subject: z.string().trim().min(2, 'Subject must be at least 2 characters').max(100),
    semester: z.coerce.number().int().min(1, 'Semester must be 1 to 8').max(8, 'Semester must be 1 to 8'),
    tags: z.preprocess(parseTagsInput, z.array(z.string().min(1).max(30)).max(10).default([])),
    visibility: z.enum(['private', 'department', 'selected_departments', 'all_departments']).default('department'),
    allowedDepartments: z.preprocess(parseIdArrayInput, z.array(objectIdSchema).max(30).default([])),
  })
  .refine(
    (data) =>
      data.visibility !== 'selected_departments' || data.allowedDepartments.length > 0,
    {
      message: 'Select at least one target department when visibility is set to selected departments',
      path: ['allowedDepartments'],
    }
  );

const createCommentSchema = z.object({
  content: z.string().trim().min(1, 'Comment cannot be empty').max(1000, 'Comment max length is 1000 characters'),
});

module.exports = {
  noteIdParamSchema,
  commentParamSchema,
  listNotesQuerySchema,
  createNoteSchema,
  createCommentSchema,
};
