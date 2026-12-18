const { rateLimit } = require('express-rate-limit');

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === 'test' ? 100 : 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Try again later.',
    },
  },
});

const captureLimit = Number.parseInt(process.env.CAPTURE_RATE_LIMIT_PER_MIN || '120', 10);
const captureLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number.isInteger(captureLimit) && captureLimit > 0 ? captureLimit : 120,
  keyGenerator: (req) => req.params.token || 'missing-token',
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests for this webhook endpoint. Try again later.',
    },
  },
});

module.exports = { authLimiter, captureLimiter };
