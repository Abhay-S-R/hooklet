function formatIssues(issues) {
  return issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}

function validate({ body, params, query } = {}) {
  return (req, res, next) => {
    const validated = {};
    const errors = [];

    for (const [key, schema] of Object.entries({ body, params, query })) {
      if (!schema) continue;
      const parsed = schema.safeParse(req[key]);
      if (parsed.success) {
        validated[key] = parsed.data;
      } else {
        errors.push(...formatIssues(parsed.error.issues));
      }
    }

    if (errors.length) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid input',
          details: errors,
        },
      });
    }

    req.validated = { ...req.validated, ...validated };
    return next();
  };
}

module.exports = validate;
