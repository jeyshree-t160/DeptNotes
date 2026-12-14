const { z } = require('zod');
const { objectIdSchema } = require('./authSchemas');

const userIdParamSchema = z.object({
  id: objectIdSchema,
});

const listUsersQuerySchema = z.object({
  status: z.enum(['pending', 'active', 'suspended']).optional(),
  role: z.enum(['student', 'faculty', 'hod', 'super_admin']).optional(),
  departmentId: objectIdSchema.optional(),
});

const updateUserStatusSchema = z.object({
  status: z.enum(['active', 'suspended']).optional(),
  role: z.enum(['student', 'faculty', 'hod']).optional(),
}).refine((d) => d.status !== undefined || d.role !== undefined, {
  message: 'At least status or role must be provided',
});

const createDepartmentSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(12)
    .regex(/^[A-Z0-9_-]+$/, 'Code must contain only uppercase letters, numbers, - or _'),
  name: z.string().trim().min(2).max(100),
  accentColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Accent color must be a valid 6-digit hex color')
    .default('#2563EB'),
});

const updateDepartmentSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  accentColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Accent color must be a valid 6-digit hex color')
    .optional(),
  isActive: z.boolean().optional(),
});

const updateSettingsSchema = z.object({
  watermarkEnabled: z.boolean(),
});

module.exports = {
  userIdParamSchema,
  listUsersQuerySchema,
  updateUserStatusSchema,
  createDepartmentSchema,
  updateDepartmentSchema,
  updateSettingsSchema,
};
