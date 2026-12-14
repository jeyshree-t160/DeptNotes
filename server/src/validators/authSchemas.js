const { z } = require('zod');
const { REGISTER_NUMBER_REGEX } = require('../utils/registerNumber');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const registerNumberSchema = z
  .string()
  .trim()
  .regex(REGISTER_NUMBER_REGEX, 'Register number must be exactly 16 digits (numbers only)');

const passwordPolicySchema = z
  .string()
  .min(10, 'Password must be at least 10 characters long')
  .max(128, 'Password must be at most 128 characters long')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character');

const registerSchema = z
  .object({
    role: z.enum(['student', 'faculty']),
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80).optional(),
    email: z.string().trim().email('Valid email address is required').toLowerCase().optional(),
    registerNumber: registerNumberSchema.optional(),
    departmentId: objectIdSchema.optional(),
    batch: z.coerce.number().int().min(1990).max(2100).optional(),
    password: passwordPolicySchema,
  })
  .superRefine((data, ctx) => {
    if (data.role === 'student') {
      if (!data.registerNumber) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: '16-digit register number is required for student registration',
          path: ['registerNumber'],
        });
      }
    } else {
      if (!data.email) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Valid email address is required',
          path: ['email'],
        });
      }
      if (!data.name) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Full name is required',
          path: ['name'],
        });
      }
      if (!data.departmentId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Department is required',
          path: ['departmentId'],
        });
      }
    }
  });

const loginSchema = z
  .object({
    email: z.string().trim().email('Valid email address is required').toLowerCase().optional(),
    registerNumber: registerNumberSchema.optional(),
    password: z.string().min(1, 'Password is required').max(128),
  })
  .refine((d) => Boolean(d.email) !== Boolean(d.registerNumber), {
    message: 'Provide either an email address or a 16-digit register number',
  });

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: passwordPolicySchema,
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from current password',
    path: ['newPassword'],
  });

module.exports = {
  objectIdSchema,
  registerNumberSchema,
  passwordPolicySchema,
  registerSchema,
  loginSchema,
  changePasswordSchema,
};
