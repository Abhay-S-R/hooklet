const { z } = require('zod');

const credentialsSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .transform((email) => email.toLowerCase()),
  password: z.string().min(8).max(128),
});

module.exports = {
  registerSchema: credentialsSchema,
  loginSchema: credentialsSchema,
};
