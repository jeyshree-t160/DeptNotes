const { z } = require('zod');
const { objectIdSchema } = require('./authSchemas');

function parseArrayInput(raw) {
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

function parseBoolInput(raw, fallback = false) {
  if (typeof raw === 'boolean') return raw;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

function parseOptionalNumber(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const num = Number(raw);
  return Number.isNaN(num) ? raw : num;
}

function parseOptionalDate(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  return raw;
}

const announcementIdParamSchema = z.object({
  id: objectIdSchema,
});

const listAnnouncementsQuerySchema = z.object({
  scope: z.enum(['feed', 'manage']).optional().default('feed'),
  status: z.enum(['draft', 'scheduled', 'published', 'expired', 'archived', 'all']).optional(),
  priority: z.enum(['normal', 'important']).optional(),
});

const createAnnouncementSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
    message: z.string().trim().min(1, 'Message is required').max(3000),
    audienceScope: z.enum(['all', 'selected_departments', 'roles']).default('all'),
    targetDepartments: z.preprocess(parseArrayInput, z.array(objectIdSchema).max(30).default([])),
    targetRoles: z.preprocess(
      parseArrayInput,
      z.array(z.enum(['student', 'faculty', 'hod', 'super_admin'])).max(4).default([])
    ),
    targetBatch: z.preprocess(
      parseOptionalNumber,
      z.number().int().min(1990).max(2100).nullable().optional().default(null)
    ),
    priority: z.enum(['normal', 'important']).default('normal'),
    pinned: z.preprocess((v) => parseBoolInput(v, false), z.boolean().default(false)),
    status: z.enum(['draft', 'scheduled', 'published']).default('published'),
    publishAt: z.preprocess(parseOptionalDate, z.coerce.date().nullable().optional().default(null)),
    expiresAt: z.preprocess(parseOptionalDate, z.coerce.date().nullable().optional().default(null)),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'scheduled' && !data.publishAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Publish date/time is required for scheduled announcements',
        path: ['publishAt'],
      });
    }
    if (data.audienceScope === 'roles' && data.targetRoles.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Select at least one role when targeting specific roles',
        path: ['targetRoles'],
      });
    }
    if (data.publishAt && data.expiresAt && data.expiresAt <= data.publishAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Expiry date must be after publish date',
        path: ['expiresAt'],
      });
    }
  });

const updateAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(150).optional(),
  message: z.string().trim().min(1).max(3000).optional(),
  audienceScope: z.enum(['all', 'selected_departments', 'roles']).optional(),
  targetDepartments: z.preprocess(parseArrayInput, z.array(objectIdSchema).max(30)).optional(),
  targetRoles: z.preprocess(
    parseArrayInput,
    z.array(z.enum(['student', 'faculty', 'hod', 'super_admin'])).max(4)
  ).optional(),
  targetBatch: z.preprocess(
    parseOptionalNumber,
    z.number().int().min(1990).max(2100).nullable()
  ).optional(),
  priority: z.enum(['normal', 'important']).optional(),
  pinned: z.preprocess((v) => parseBoolInput(v, false), z.boolean()).optional(),
  status: z.enum(['draft', 'scheduled', 'published', 'archived']).optional(),
  publishAt: z.preprocess(parseOptionalDate, z.coerce.date().nullable()).optional(),
  expiresAt: z.preprocess(parseOptionalDate, z.coerce.date().nullable()).optional(),
});

module.exports = {
  announcementIdParamSchema,
  listAnnouncementsQuerySchema,
  createAnnouncementSchema,
  updateAnnouncementSchema,
};
