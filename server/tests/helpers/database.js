const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongoServer;

async function connectTestDatabase() {
  process.env.JWT_SECRET ||= 'this-is-a-test-only-secret-with-more-than-32-characters';
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}

async function clearTestDatabase() {
  const collections = mongoose.connection.collections;
  await Promise.all(
    Object.values(collections).map((collection) => collection.deleteMany({})),
  );
}

async function disconnectTestDatabase() {
  await mongoose.disconnect();
  await mongoServer?.stop();
  mongoServer = undefined;
}

module.exports = {
  connectTestDatabase,
  clearTestDatabase,
  disconnectTestDatabase,
};
