const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('node:path');
const healthRoutes = require('./routes/health.routes');
const captureRoutes = require('./routes/capture.routes');
const authRoutes = require('./routes/auth.routes');
const endpointsRoutes = require('./routes/endpoints.routes');
const requestsRoutes = require('./routes/requests.routes');
const requireAuth = require('./middleware/requireAuth');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const swaggerUi = require('swagger-ui-express');
const yaml = require('js-yaml');
const fs = require('node:fs');

const swaggerDocument = yaml.load(
  fs.readFileSync(path.join(__dirname, 'openapi.yaml'), 'utf8'),
);
const swaggerUiHandler = swaggerUi.setup(swaggerDocument, {
  customSiteTitle: 'Hooklet API documentation',
  swaggerOptions: { persistAuthorization: true },
});

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(
  morgan('tiny', {
    skip: (req) => req.originalUrl.startsWith('/hook/'),
  }),
);

// Register the public raw-body capture door before the management JSON parser.
app.use('/hook/:token', captureRoutes);

app.use(express.json({ limit: '100kb' }));
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/endpoints/:endpointId/requests', requireAuth, requestsRoutes);
app.use('/api/endpoints', requireAuth, endpointsRoutes);

// Serve Swagger UI directly and at the same-origin /swagger-ui.html shortcut.
app.use('/swagger', swaggerUi.serve, swaggerUiHandler);
app.use(swaggerUi.serve);
app.get('/swagger-ui.html', swaggerUiHandler);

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
