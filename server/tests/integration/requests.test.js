const { randomUUID } = require('node:crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/app');
const CapturedRequest = require('../../src/models/CapturedRequest');
const {
  connectTestDatabase,
  clearTestDatabase,
  disconnectTestDatabase,
} = require('../helpers/database');

const password = 'a-long-test-password';

beforeAll(connectTestDatabase);
afterEach(clearTestDatabase);
afterAll(disconnectTestDatabase);

async function createOwnedEndpoint() {
  const email = `requests-${randomUUID()}@example.com`;
  const registration = await request(app).post('/api/auth/register').send({ email, password });
  const endpointResponse = await request(app)
    .post('/api/endpoints')
    .set('Authorization', `Bearer ${registration.body.token}`)
    .send({ name: 'Requests test' });

  return {
    endpoint: endpointResponse.body.endpoint,
    token: registration.body.token,
  };
}

async function seedRequest(endpoint, overrides = {}) {
  const body = overrides.body ?? '';
  return CapturedRequest.create({
    endpoint: new mongoose.Types.ObjectId(endpoint.id),
    method: 'POST',
    url: `/hook/${endpoint.token}`,
    headers: [],
    body,
    bodyEncoding: 'utf8',
    contentType: 'text/plain',
    size: Buffer.byteLength(body),
    ip: '127.0.0.1',
    receivedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  });
}

describe('request history and detail', () => {
  test('returns summaries newest-first and paginates with a stable cursor', async () => {
    const { endpoint, token } = await createOwnedEndpoint();
    const timestamp = new Date('2026-01-01T00:00:00.000Z');
    const ids = [
      '000000000000000000000001',
      '000000000000000000000002',
      '000000000000000000000003',
    ];
    for (let index = 0; index < ids.length; index += 1) {
      await seedRequest(endpoint, {
        _id: new mongoose.Types.ObjectId(ids[index]),
        body: `request-${index + 1}`,
        receivedAt: timestamp,
      });
    }

    const firstPage = await request(app)
      .get(`/api/endpoints/${endpoint.id}/requests`)
      .set('Authorization', `Bearer ${token}`)
      .query({ limit: 2 });
    await seedRequest(endpoint, {
      _id: new mongoose.Types.ObjectId('000000000000000000000004'),
      body: 'arrived later',
      receivedAt: new Date('2026-01-02T00:00:00.000Z'),
    });
    const secondPage = await request(app)
      .get(`/api/endpoints/${endpoint.id}/requests`)
      .set('Authorization', `Bearer ${token}`)
      .query({ limit: 2, cursor: firstPage.body.nextCursor });

    expect(firstPage.status).toBe(200);
    expect(firstPage.body.requests.map((item) => item.id)).toEqual([ids[2], ids[1]]);
    expect(firstPage.body.nextCursor).toEqual(expect.any(String));
    expect(secondPage.status).toBe(200);
    expect(secondPage.body.requests.map((item) => item.id)).toEqual([ids[0]]);
  });

  test('combines method, date, and literal text filters', async () => {
    const { endpoint, token } = await createOwnedEndpoint();
    await seedRequest(endpoint, {
      method: 'POST',
      url: `/hook/${endpoint.token}?type=payment`,
      body: 'payment captured',
      receivedAt: new Date('2026-03-10T12:00:00.000Z'),
    });
    await seedRequest(endpoint, {
      method: 'GET',
      url: `/hook/${endpoint.token}?type=payment`,
      body: 'a.b(',
      receivedAt: new Date('2026-03-11T12:00:00.000Z'),
    });
    await seedRequest(endpoint, {
      method: 'DELETE',
      body: 'payment cancelled',
      receivedAt: new Date('2026-03-10T12:00:00.000Z'),
    });

    const combined = await request(app)
      .get(`/api/endpoints/${endpoint.id}/requests`)
      .set('Authorization', `Bearer ${token}`)
      .query({
        method: ['POST', 'GET'],
        from: '2026-03-10T00:00:00.000Z',
        to: '2026-03-10T23:59:59.999Z',
        q: 'payment',
      });
    const literalSearch = await request(app)
      .get(`/api/endpoints/${endpoint.id}/requests`)
      .set('Authorization', `Bearer ${token}`)
      .query({ q: 'a.b(' });

    expect(combined.status).toBe(200);
    expect(combined.body.requests).toHaveLength(1);
    expect(combined.body.requests[0].method).toBe('POST');
    expect(literalSearch.status).toBe(200);
    expect(literalSearch.body.requests).toHaveLength(1);
    expect(literalSearch.body.requests[0].method).toBe('GET');
  });

  test('shows parsed JSON and keeps duplicate query parameters in detail', async () => {
    const { endpoint, token } = await createOwnedEndpoint();
    const stored = await seedRequest(endpoint, {
      url: `/hook/${endpoint.token}?x=1&x=2`,
      body: '{"id":"evt_1","amount":4999}',
      contentType: 'application/json',
    });
    const response = await request(app)
      .get(`/api/endpoints/${endpoint.id}/requests/${stored._id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.request.query).toEqual([
      { name: 'x', value: '1' },
      { name: 'x', value: '2' },
    ]);
    expect(response.body.request.bodyView).toEqual({
      kind: 'json',
      value: { id: 'evt_1', amount: 4999 },
    });
  });

  test('marks malformed JSON as unparseable while returning its raw body', async () => {
    const { endpoint, token } = await createOwnedEndpoint();
    const stored = await seedRequest(endpoint, {
      body: '{"a":',
      contentType: 'application/json',
    });
    const response = await request(app)
      .get(`/api/endpoints/${endpoint.id}/requests/${stored._id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.request.body).toBe('{"a":');
    expect(response.body.request.bodyView.kind).toBe('unparseable');
  });

  test('builds form body views without dropping repeated fields', async () => {
    const { endpoint, token } = await createOwnedEndpoint();
    const stored = await seedRequest(endpoint, {
      body: 'tag=one&tag=two&space=a+b',
      contentType: 'application/x-www-form-urlencoded',
    });
    const response = await request(app)
      .get(`/api/endpoints/${endpoint.id}/requests/${stored._id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.request.bodyView).toEqual({
      kind: 'form',
      fields: [
        { name: 'tag', value: 'one' },
        { name: 'tag', value: 'two' },
        { name: 'space', value: 'a b' },
      ],
    });
  });

  test('returns binary, multipart, text, and empty body views', async () => {
    const { endpoint, token } = await createOwnedEndpoint();
    const cases = [
      {
        body: 'AAEC/w==',
        bodyEncoding: 'base64',
        contentType: 'application/octet-stream',
        expected: 'binary',
      },
      {
        body: '--boundary\r\npart',
        contentType: 'multipart/form-data; boundary=x',
        expected: 'multipart',
      },
      { body: 'hello', contentType: 'text/plain', expected: 'text' },
      { body: '', contentType: '', expected: 'empty' },
    ];

    for (const item of cases) {
      const stored = await seedRequest(endpoint, item);
      const response = await request(app)
        .get(`/api/endpoints/${endpoint.id}/requests/${stored._id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body.request.bodyView.kind).toBe(item.expected);
    }
  });

  test('returns 404 for another user and for an invalid request ID is a 400', async () => {
    const owner = await createOwnedEndpoint();
    const other = await createOwnedEndpoint();
    const stored = await seedRequest(owner.endpoint);
    const foreign = await request(app)
      .get(`/api/endpoints/${owner.endpoint.id}/requests/${stored._id}`)
      .set('Authorization', `Bearer ${other.token}`);
    const foreignDelete = await request(app)
      .delete(`/api/endpoints/${owner.endpoint.id}/requests/${stored._id}`)
      .set('Authorization', `Bearer ${other.token}`);
    const foreignClear = await request(app)
      .delete(`/api/endpoints/${owner.endpoint.id}/requests`)
      .set('Authorization', `Bearer ${other.token}`);
    const invalid = await request(app)
      .get(`/api/endpoints/${owner.endpoint.id}/requests/not-an-object-id`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(foreign.status).toBe(404);
    expect(foreignDelete.status).toBe(404);
    expect(foreignClear.status).toBe(404);
    expect(invalid.status).toBe(400);
    expect(await CapturedRequest.countDocuments({ endpoint: owner.endpoint.id })).toBe(1);
  });

  test('rejects a malformed cursor with a validation response', async () => {
    const { endpoint, token } = await createOwnedEndpoint();
    const response = await request(app)
      .get(`/api/endpoints/${endpoint.id}/requests`)
      .set('Authorization', `Bearer ${token}`)
      .query({ cursor: 'not-a-cursor' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_CURSOR');
  });

  test('returns an empty page when filters match no requests', async () => {
    const { endpoint, token } = await createOwnedEndpoint();
    const response = await request(app)
      .get(`/api/endpoints/${endpoint.id}/requests`)
      .set('Authorization', `Bearer ${token}`)
      .query({ q: 'no-such-event' });

    expect(response.status).toBe(200);
    expect(response.body.requests).toEqual([]);
    expect(response.body.nextCursor).toBeNull();
  });

  test('deletes one request and clears the remaining endpoint history', async () => {
    const { endpoint, token } = await createOwnedEndpoint();
    const first = await seedRequest(endpoint, { body: 'first' });
    await seedRequest(endpoint, { body: 'second' });
    const headers = { Authorization: `Bearer ${token}` };

    const deleted = await request(app)
      .delete(`/api/endpoints/${endpoint.id}/requests/${first._id}`)
      .set(headers);
    const remaining = await CapturedRequest.countDocuments({ endpoint: endpoint.id });
    const cleared = await request(app)
      .delete(`/api/endpoints/${endpoint.id}/requests`)
      .set(headers);

    expect(deleted.status).toBe(204);
    expect(remaining).toBe(1);
    expect(cleared.status).toBe(204);
    expect(await CapturedRequest.countDocuments({ endpoint: endpoint.id })).toBe(0);
  });
});
