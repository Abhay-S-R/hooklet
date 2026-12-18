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

  try {
    await realtime.close();
    if (server?.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
    await disconnectDatabase();
  } catch (error) {
    console.error('Error while shutting down:', error);
    process.exitCode = 1;
  }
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
