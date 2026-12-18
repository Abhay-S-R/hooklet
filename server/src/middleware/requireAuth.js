const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
  }

  try {
    const payload = jwt.verify(match[1], process.env.JWT_SECRET || '', {
      algorithms: ['HS256'],
    });
    if (!payload.sub) throw new Error('Token subject is missing');
    req.user = { id: payload.sub };
    return next();
  } catch (_error) {
    return res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
  }
}

module.exports = requireAuth;
