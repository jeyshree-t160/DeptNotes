const { z } = require('zod');
const { objectIdSchema } = require('./authSchemas');

const studentIdParamSchema = z.object({
  id: objectIdSchema,
});

const listStudentsQuerySchema = z.object({
  departmentId: objectIdSchema.optional(),
  batch: z.coerce.number().int().min(1990).max(2100).optional(),
  lifecycleStatus: z.enum(['active', 'graduated', 'suspended', 'removed', 'all']).optional(),
  q: z.string().trim().max(80).optional(),
});

const previewLifecycleActionSchema = z.object({
  studentIds: z.array(objectIdSchema).max(500).optional().default([]),
  batch: z.coerce.number().int().min(1990).max(2100).optional(),
  departmentId: objectIdSchema.optional(),
  csvText: z.string().trim().max(250000).optional(),
  targetLifecycle: z.enum(['graduated', 'removed']).default('graduated'),
  removalMode: z
    .enum(['deactivate', 'former_student', 'transfer_to_department', 'permanent_delete'])
    .default('deactivate'),
});

const bulkLifecycleActionSchema = z
  .object({
    studentIds: z.array(objectIdSchema).max(500).optional().default([]),
    batch: z.coerce.number().int().min(1990).max(2100).optional(),
    departmentId: objectIdSchema.optional(),
    csvText: z.string().trim().max(250000).optional(),
    targetLifecycle: z.enum(['graduated', 'removed']).default('graduated'),
    removalMode: z
      .enum(['deactivate', 'former_student', 'transfer_to_department', 'permanent_delete'])
      .default('deactivate'),
    notesAction: z.enum(['delete', 'anonymise']).default('anonymise'),
    confirmationText: z.string().trim().optional(),
  })
  .refine(
    (d) => d.studentIds.length > 0 || d.batch !== undefined || Boolean(d.csvText),
    { message: 'Select students, a batch, or provide a CSV of register numbers' }
  );

const promoteBatchSchema = z.object({
  batch: z.coerce.number().int().min(1990).max(2100),
  departmentId: objectIdSchema.optional(),
  incrementSemesters: z.coerce.number().int().min(1).max(2).default(1),
});

module.exports = {
  studentIdParamSchema,
  listStudentsQuerySchema,
  previewLifecycleActionSchema,
  bulkLifecycleActionSchema,
  promoteBatchSchema,
};
