const dotenv = require('dotenv');
const { z } = require('zod');

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGO_URI: z.string().min(1, 'MONGO_URI is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  PUBLIC_BASE_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().url().optional(),
  ),
  CLIENT_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().url().optional(),
  ),
  MAX_BODY_BYTES: z.coerce.number().int().positive().default(1_048_576),
  MAX_ENDPOINTS_PER_USER: z.coerce.number().int().positive().default(10),
  MAX_REQUESTS_PER_ENDPOINT: z.coerce.number().int().positive().default(200),
  RETENTION_DAYS: z.coerce.number().int().positive().default(7),
  CAPTURE_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(120),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  const details = result.error.issues
    .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment configuration:\n${details}`);
  process.exit(1);
}

module.exports = Object.freeze(result.data);
