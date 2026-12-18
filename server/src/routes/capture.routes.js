const express = require('express');
const captureController = require('../controllers/capture.controller');
const { captureLimiter } = require('../middleware/rateLimiters');

const router = express.Router({ mergeParams: true });

router.all(
  '/',
  captureLimiter,
  express.raw({ type: '*/*', limit: process.env.MAX_BODY_BYTES || '1mb' }),
  captureController.handle,
);

module.exports = router;
