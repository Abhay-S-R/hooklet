process.env.MAX_BODY_BYTES = '1048576';
process.env.CAPTURE_RATE_LIMIT_PER_MIN = '2';

const { randomUUID } = require('node:crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/app');
const {
  connectTestDatabase,
  clearTestDatabase,
  disconnectTestDatabase,
} = require('../helpers/database');

const baseCredentials = {
  password: 'a-long-test-password',
};

beforeAll(connectTestDatabase);
afterEach(clearTestDatabase);
afterAll(disconnectTestDatabase);

async function createCaptureUrl() {
  const email = `capture-${randomUUID()}@example.com`;
  const registration = await request(app)
    .post('/api/auth/register')
    .send({ ...baseCredentials, email });
  const endpointResponse = await request(app)
    .post('/api/endpoints')
    .set('Authorization', `Bearer ${registration.body.token}`)
    .send({ name: 'Capture test' });

  return endpointResponse.body.endpoint;
}

async function savedRequests(endpointId) {
  return mongoose.connection
    .collection('capturedrequests')
    .find({ endpoint: new mongoose.Types.ObjectId(endpointId) })
    .toArray();
}

describe('public webhook capture', () => {
  test('captures a JSON request and acknowledges it with the stored request ID', async () => {
    const endpoint = await createCaptureUrl();
    const body = '{"id":"evt_123","amount":4999}';
    const response = await request(app)
      .post(`${endpoint.url.replace(/^https?:\/\/[^/]+/, '')}?source=test`)
      .set('Content-Type', 'application/json')
      .set('X-Event-Type', 'payment.captured')
      .send(body);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ received: true });
    const [stored] = await savedRequests(endpoint.id);
    expect(response.body.id).toBe(stored._id.toString());
    expect(stored.method).toBe('POST');
    expect(stored.url).toBe(`/hook/${endpoint.token}?source=test`);
    expect(stored.body).toBe(body);
    expect(stored.bodyEncoding).toBe('utf8');
    expect(stored.size).toBe(Buffer.byteLength(body));
  });

  test('stores malformed JSON intact instead of rejecting the capture', async () => {
    const endpoint = await createCaptureUrl();
    const body = '{"a":';
    const response = await request(app)
      .post(endpoint.url.replace(/^https?:\/\/[^/]+/, ''))
      .set('Content-Type', 'application/json')
      .send(body);

    expect(response.status).toBe(200);
    expect((await savedRequests(endpoint.id))[0].body).toBe(body);
  });

  test('stores JSON keys containing MongoDB operators and dots unchanged', async () => {
    const endpoint = await createCaptureUrl();
    const body = '{"$set":1,"a.b":2}';
    const response = await request(app)
      .post(endpoint.url.replace(/^https?:\/\/[^/]+/, ''))
      .set('Content-Type', 'application/json')
      .send(body);

    expect(response.status).toBe(200);
    expect((await savedRequests(endpoint.id))[0].body).toBe(body);
  });

  test('stores form-encoded request bodies as their original text', async () => {
    const endpoint = await createCaptureUrl();
    const body = 'event=payment.captured&tag=one&tag=two';
    const response = await request(app)
      .post(endpoint.url.replace(/^https?:\/\/[^/]+/, ''))
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send(body);

    expect(response.status).toBe(200);
    expect((await savedRequests(endpoint.id))[0].body).toBe(body);
  });

  test('stores invalid UTF-8 bytes as base64 without corrupting them', async () => {
    const endpoint = await createCaptureUrl();
    const bytes = Buffer.from([0x7b, 0xff, 0x00, 0x7d]);
    const response = await request(app)
      .post(endpoint.url.replace(/^https?:\/\/[^/]+/, ''))
      .set('Content-Type', 'application/octet-stream')
      .send(bytes);

    expect(response.status).toBe(200);
    const [stored] = await savedRequests(endpoint.id);
    expect(stored.bodyEncoding).toBe('base64');
    expect(Buffer.from(stored.body, 'base64')).toEqual(bytes);
  });

  test('preserves repeated raw headers and duplicate query parameters', async () => {
    const endpoint = await createCaptureUrl();
    const response = await request(app)
      .post(`${endpoint.url.replace(/^https?:\/\/[^/]+/, '')}?x=1&x=2`)
      .set('X-Repeat', ['first', 'second'])
      .send('payload');

    expect(response.status).toBe(200);
    const [stored] = await savedRequests(endpoint.id);
    expect(stored.url).toBe(`/hook/${endpoint.token}?x=1&x=2`);
    expect(stored.headers.filter((header) => header.name.toLowerCase() === 'x-repeat'))
      .toEqual([
        { name: 'X-Repeat', value: 'first' },
        { name: 'X-Repeat', value: 'second' },
      ]);
  });

  test('captures a bodyless GET with its query string', async () => {
    const endpoint = await createCaptureUrl();
    const response = await request(app).get(
      `${endpoint.url.replace(/^https?:\/\/[^/]+/, '')}?x=1&x=2`,
    );

    expect(response.status).toBe(200);
    const [stored] = await savedRequests(endpoint.id);
    expect(stored.method).toBe('GET');
    expect(stored.url).toBe(`/hook/${endpoint.token}?x=1&x=2`);
    expect(stored.body).toBe('');
    expect(stored.size).toBe(0);
  });

  test('accepts OPTIONS like any other capture method', async () => {
    const endpoint = await createCaptureUrl();
    const response = await request(app).options(
      endpoint.url.replace(/^https?:\/\/[^/]+/, ''),
    );

    expect(response.status).toBe(200);
    expect((await savedRequests(endpoint.id))[0].method).toBe('OPTIONS');
  });

  test('rejects a body over the configured size limit without storing it', async () => {
    const endpoint = await createCaptureUrl();
    const body = Buffer.alloc(1_500_000, 0x61);
    const response = await request(app)
      .post(endpoint.url.replace(/^https?:\/\/[^/]+/, ''))
      .set('Content-Type', 'application/octet-stream')
      .send(body);

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(await savedRequests(endpoint.id)).toHaveLength(0);
  });

  test('returns 404 for an unknown endpoint token', async () => {
    const response = await request(app).post('/hook/unknown-token').send('payload');

    expect(response.status).toBe(404);
    expect(await mongoose.connection.collection('capturedrequests').countDocuments())
      .toBe(0);
  });

  test('shares the rate limit by endpoint token across source IPs', async () => {
    const endpoint = await createCaptureUrl();
    const path = endpoint.url.replace(/^https?:\/\/[^/]+/, '');
    const first = await request(app).post(path).set('X-Forwarded-For', '192.0.2.1');
    const second = await request(app).post(path).set('X-Forwarded-For', '192.0.2.2');
    const third = await request(app).post(path).set('X-Forwarded-For', '192.0.2.3');

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');
    expect(await savedRequests(endpoint.id)).toHaveLength(2);
  });
});
