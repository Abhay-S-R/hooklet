function errorHandler(error, _req, res, _next) {
  let status = error.status || error.statusCode || 500;
  let code = error.code || 'INTERNAL_ERROR';
  let message = error.message || 'An unexpected error occurred';

  if (error.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body is too large';
  } else if (error.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body must be valid JSON';
  } else if (status >= 500) {
    status = 500;
    code = 'INTERNAL_ERROR';
    message = 'An unexpected error occurred';
  }

  if (process.env.NODE_ENV !== 'production' && status >= 500) {
    console.error(error);
  }

  const payload = { code, message };
  if (error.details !== undefined && status < 500) {
    payload.details = error.details;
  }

  res.status(status).json({ error: payload });
}

module.exports = errorHandler;
