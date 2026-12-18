const { z } = require('zod');

const endpointIdSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid endpoint id'),
});

const endpointNameSchema = z.object({
  name: z.string().trim().min(1).max(60),
});

module.exports = { endpointIdSchema, endpointNameSchema };
