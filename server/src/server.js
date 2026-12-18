const http = require('node:http');
const config = require('./config/env');
const app = require('./app');
const { connectDatabase, disconnectDatabase } = require('./config/db');
const realtime = require('./services/realtime');

let server;
let shutdownStarted = false;

async function start() {
  await connectDatabase(config.MONGO_URI);

  server = http.createServer(app);
  realtime.init(server);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.PORT, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  console.log(`Hooklet server listening on port ${config.PORT}`);
  return server;
}

async function shutdown(signal = 'shutdown') {
  if (shutdownStarted) return;
  shutdownStarted = true;
  console.log(`${signal} received; closing server`);

  let shutdownFailed = false;
  const closeResource = async (label, operation) => {
    try {
      await operation();
    } catch (error) {
      shutdownFailed = true;
      console.error(`Error while closing ${label}:`, error);
    }
  };

  await closeResource('Socket.IO', () => realtime.close());
  if (server?.listening) {
    await closeResource(
      'HTTP server',
      () =>
        new Promise((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    );
  }
  await closeResource('MongoDB connection', () => disconnectDatabase());
  if (shutdownFailed) process.exitCode = 1;
}

if (require.main === module) {
  start().catch(async (error) => {
    console.error('Failed to start Hooklet:', error);
    await shutdown('startup failure');
    process.exitCode = 1;
  });

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = { start, shutdown };
