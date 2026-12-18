const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('node:path');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const endpointsRoutes = require('./routes/endpoints.routes');
const requireAuth = require('./middleware/requireAuth');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(
  morgan('tiny', {
    skip: (req) => req.originalUrl.startsWith('/hook/'),
  }),
);

// Keep the public capture door ahead of JSON parsing so arbitrary payloads
// can be read as bytes. Task 3 replaces this temporary handler with capture.
app.all(
  '/hook/:token',
  express.raw({ type: '*/*', limit: process.env.MAX_BODY_BYTES || '1mb' }),
  (_req, res) => {
    res.status(501).json({
      error: {
        code: 'CAPTURE_NOT_READY',
        message: 'Webhook capture is not available yet',
      },
    });
  },
);

app.use(express.json({ limit: '100kb' }));
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/endpoints', requireAuth, endpointsRoutes);

if (process.env.NODE_ENV === 'production') {
  const clientBuild = path.join(__dirname, '../../client/dist');
  app.use(express.static(clientBuild));
  app.get('/{*splat}', (req, res, next) => {
    if (
      req.path === '/api' ||
      req.path.startsWith('/api/') ||
      req.path.startsWith('/hook/')
    ) {
      return next();
    }
    return res.sendFile(path.join(clientBuild, 'index.html'));
  });
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
