const { z } = require('zod');

const endpointIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid endpoint id');
const requestIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid request id');

const requestParamsSchema = z.object({
  endpointId: endpointIdSchema,
  requestId: requestIdSchema,
});

const requestListParamsSchema = z.object({ endpointId: endpointIdSchema });

const methodsSchema = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((value) =>
    value === undefined
      ? []
      : (Array.isArray(value) ? value : [value])
          .flatMap((item) => item.split(','))
          .map((item) => item.trim().toUpperCase())
          .filter(Boolean),
  );

const requestListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().min(1).max(512).optional(),
    method: methodsSchema,
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    q: z.string().trim().max(120).optional(),
  })
  .superRefine((query, context) => {
    if (query.from && query.to && query.from > query.to) {
      context.addIssue({
        code: 'custom',
        path: ['from'],
        message: 'from must be earlier than or equal to to',
      });
    }
  });

module.exports = {
  requestParamsSchema,
  requestListParamsSchema,
  requestListQuerySchema,
};
