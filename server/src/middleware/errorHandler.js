function errorHandler(error, _req, res, _next) {
  let status = error.status || error.statusCode || 500;
  let code = error.code || 'INTERNAL_ERROR';
  let message = error.message || 'An unexpected error occurred';
  let details = error.details;

  if (error.code === 11000) {
    status = 409;
    code = 'CONFLICT';
    message = 'A record with that value already exists';
  } else if (error.name === 'CastError') {
    status = 400;
    code = 'INVALID_ID';
    message = 'Invalid resource id';
  } else if (error.name === 'ValidationError') {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Invalid input';
    details = Object.values(error.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
  } else if (error.type === 'entity.too.large') {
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

  const payload = { code: typeof code === 'string' ? code : 'INTERNAL_ERROR', message };
  if (details !== undefined && status < 500) {
    payload.details = details;
  }

  res.status(status).json({ error: payload });
}

module.exports = errorHandler;
