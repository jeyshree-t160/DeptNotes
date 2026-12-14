const { z } = require('zod');
const { objectIdSchema, registerNumberSchema } = require('./authSchemas');

const rosterIdParamSchema = z.object({
  id: objectIdSchema,
});

const listRosterQuerySchema = z.object({
  departmentId: objectIdSchema.optional(),
  batch: z.coerce.number().int().min(1990).max(2100).optional(),
  claimed: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(80).optional(),
});

const createRosterEntrySchema = z.object({
  registerNumber: registerNumberSchema,
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  departmentId: objectIdSchema.optional(),
  batch: z.coerce.number().int().min(1990).max(2100),
});

const importRosterCsvSchema = z.object({
  csvText: z.string().trim().min(1, 'CSV content is required').max(250000).optional(),
});

module.exports = {
  rosterIdParamSchema,
  listRosterQuerySchema,
  createRosterEntrySchema,
  importRosterCsvSchema,
};
