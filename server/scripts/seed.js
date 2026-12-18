const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const config = require('../src/config/env');
const bcrypt = require('bcryptjs');
const { connectDatabase, disconnectDatabase } = require('../src/config/db');
const User = require('../src/models/User');
const Endpoint = require('../src/models/Endpoint');
const CapturedRequest = require('../src/models/CapturedRequest');
const { generateEndpointToken } = require('../src/utils/token');

async function seed() {
  if (config.NODE_ENV !== 'development') {
    throw new Error('The seed script is restricted to NODE_ENV=development.');
  }

  const email = process.env.SEED_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_PASSWORD;
  if (!email || !password || password.length < 8) {
    throw new Error('Set SEED_EMAIL and SEED_PASSWORD (at least 8 characters) before seeding.');
  }

  await connectDatabase(config.MONGO_URI);

  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({
      email,
      passwordHash: await bcrypt.hash(password, 12),
    });
    console.log(`Created development user ${email}.`);
  } else {
    console.log(`Reusing ${email}; its existing password was not changed.`);
  }

  let endpoint = await Endpoint.findOne({ owner: user._id, name: 'Demo webhook' });
  if (!endpoint) {
    endpoint = await Endpoint.create({
      owner: user._id,
      name: 'Demo webhook',
      token: generateEndpointToken(),
    });
    console.log('Created the Demo webhook endpoint.');
  }

  if ((await CapturedRequest.countDocuments({ endpoint: endpoint._id })) === 0) {
    const samples = [
      {
        method: 'POST',
        url: 'source=seed&event=payment.created',
        body: '{"event":"payment.created","amount":4999}',
      },
      {
        method: 'POST',
        url: 'source=seed&event=payment.failed',
        body: '{"event":"payment.failed","reason":"card_declined"}',
      },
      { method: 'GET', url: 'source=seed&health=true', body: '' },
    ];

    await CapturedRequest.insertMany(
      samples.map((sample, index) => ({
        endpoint: endpoint._id,
        method: sample.method,
        url: `/hook/${endpoint.token}?${sample.url}`,
        headers:
          sample.method === 'POST'
            ? [
                { name: 'Content-Type', value: 'application/json' },
                { name: 'X-Seeded-Demo', value: 'true' },
              ]
            : [{ name: 'X-Seeded-Demo', value: 'true' }],
        body: sample.body,
        bodyEncoding: 'utf8',
        contentType: sample.method === 'POST' ? 'application/json' : '',
        size: Buffer.byteLength(sample.body),
        ip: '127.0.0.1',
        receivedAt: new Date(Date.now() - index * 60_000),
      })),
    );
    await Endpoint.updateOne({ _id: endpoint._id }, { $set: { lastRequestAt: new Date() } });
    console.log('Added three sample requests to the Demo webhook.');
  } else {
    console.log('The Demo webhook already has requests; existing data was left untouched.');
  }

  console.log(`Sign in with ${email} to inspect the seeded endpoint.`);
}

seed()
  .catch((error) => {
    console.error(`Seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
