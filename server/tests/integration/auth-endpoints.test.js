const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/app');
const {
  connectTestDatabase,
  clearTestDatabase,
  disconnectTestDatabase,
} = require('../helpers/database');

const credentials = {
  email: 'developer@example.com',
  password: 'a-long-test-password',
};

beforeAll(connectTestDatabase);
afterEach(clearTestDatabase);
afterAll(disconnectTestDatabase);

async function registerUser(overrides = {}) {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ ...credentials, ...overrides });

  return response;
}

async function createEndpoint(token, name = 'Test endpoint') {
  return request(app)
    .post('/api/endpoints')
    .set('Authorization', `Bearer ${token}`)
    .send({ name });
}

describe('authentication routes', () => {
  test('registers a user and never returns the password hash', async () => {
    const response = await registerUser();

    expect(response.status).toBe(201);
    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.user).toMatchObject({
      email: credentials.email,
    });
    expect(response.body.user.passwordHash).toBeUndefined();

    const storedUser = await mongoose.connection
      .collection('users')
      .findOne({ email: credentials.email });
    expect(storedUser.passwordHash).not.toBe(credentials.password);
  });

  test('rejects duplicate email addresses with 409', async () => {
    await registerUser();
    const response = await registerUser();

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });

  test('uses the same unauthorized response for unknown email and wrong password', async () => {
    await registerUser();
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ ...credentials, password: 'not-the-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ ...credentials, email: 'unknown@example.com' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(
      unknownEmail.body.error.message,
    );
  });

  test('rejects short passwords with a field-level validation error', async () => {
    const response = await registerUser({ password: 'short' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'password' }),
      ]),
    );
  });

  test('returns the current user for a valid JWT and rejects missing or expired tokens', async () => {
    const registration = await registerUser();
    const validResponse = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${registration.body.token}`);
    const missingResponse = await request(app).get('/api/auth/me');
    const expiredResponse = await request(app)
      .get('/api/auth/me')
      .set(
        'Authorization',
        `Bearer ${require('jsonwebtoken').sign(
          { sub: registration.body.user.id },
          'replace-this-with-at-least-32-random-characters',
          { expiresIn: -1 },
        )}`,
      );

    expect(validResponse.status).toBe(200);
    expect(validResponse.body.user.email).toBe(credentials.email);
    expect(missingResponse.status).toBe(401);
    expect(expiredResponse.status).toBe(401);
  });
});

describe('endpoint management routes', () => {
  test('creates an endpoint with a cryptographically random 128-bit token', async () => {
    const registration = await registerUser();
    const response = await createEndpoint(registration.body.token, 'Payments');
    const endpoint = response.body.endpoint;

    expect(response.status).toBe(201);
    expect(endpoint.name).toBe('Payments');
    expect(Buffer.from(endpoint.token, 'base64url')).toHaveLength(16);
    expect(endpoint.url).toMatch(new RegExp(`/hook/${endpoint.token}$`));
    expect(endpoint.requestCount).toBe(0);
  });

  test('lists and returns only endpoints owned by the authenticated user', async () => {
    const owner = await registerUser();
    const other = await registerUser({ email: 'other@example.com' });
    const created = await createEndpoint(owner.body.token, 'Owned endpoint');
    await createEndpoint(other.body.token, 'Other endpoint');

    const list = await request(app)
      .get('/api/endpoints')
      .set('Authorization', `Bearer ${owner.body.token}`);
    const detail = await request(app)
      .get(`/api/endpoints/${created.body.endpoint.id}`)
      .set('Authorization', `Bearer ${owner.body.token}`);

    expect(list.status).toBe(200);
    expect(list.body.endpoints).toHaveLength(1);
    expect(list.body.endpoints[0].name).toBe('Owned endpoint');
    expect(detail.status).toBe(200);
    expect(detail.body.endpoint.id).toBe(created.body.endpoint.id);
  });

  test('returns 404 when another user reads, renames, or deletes an endpoint', async () => {
    const owner = await registerUser();
    const other = await registerUser({ email: 'other@example.com' });
    const created = await createEndpoint(owner.body.token);
    const endpointId = created.body.endpoint.id;
    const auth = { Authorization: `Bearer ${other.body.token}` };

    const read = await request(app).get(`/api/endpoints/${endpointId}`).set(auth);
    const rename = await request(app)
      .patch(`/api/endpoints/${endpointId}`)
      .set(auth)
      .send({ name: 'Stolen endpoint' });
    const remove = await request(app)
      .delete(`/api/endpoints/${endpointId}`)
      .set(auth);

    expect(read.status).toBe(404);
    expect(rename.status).toBe(404);
    expect(remove.status).toBe(404);
    const storedEndpoint = await mongoose.connection
      .collection('endpoints')
      .findOne({ _id: new mongoose.Types.ObjectId(endpointId) });
    expect(storedEndpoint.name).toBe('Test endpoint');
  });

  test('renames and deletes an owned endpoint and its captured requests', async () => {
    const owner = await registerUser();
    const created = await createEndpoint(owner.body.token);
    const endpointId = created.body.endpoint.id;
    await mongoose.connection.collection('capturedrequests').insertOne({
      endpoint: new mongoose.Types.ObjectId(endpointId),
      method: 'POST',
      url: '/hook/test',
      receivedAt: new Date(),
    });

    const renamed = await request(app)
      .patch(`/api/endpoints/${endpointId}`)
      .set('Authorization', `Bearer ${owner.body.token}`)
      .send({ name: 'Renamed endpoint' });
    const deleted = await request(app)
      .delete(`/api/endpoints/${endpointId}`)
      .set('Authorization', `Bearer ${owner.body.token}`);

    expect(renamed.status).toBe(200);
    expect(renamed.body.endpoint.name).toBe('Renamed endpoint');
    expect(deleted.status).toBe(204);
    expect(
      await mongoose.connection
        .collection('endpoints')
        .findOne({ _id: new mongoose.Types.ObjectId(endpointId) }),
    ).toBeNull();
    expect(
      await mongoose.connection
        .collection('capturedrequests')
        .countDocuments({ endpoint: new mongoose.Types.ObjectId(endpointId) }),
    ).toBe(0);
  });

  test('rejects endpoint creation above the per-user cap', async () => {
    const registration = await registerUser();
    for (let index = 0; index < 10; index += 1) {
      const response = await createEndpoint(registration.body.token, `Endpoint ${index}`);
      expect(response.status).toBe(201);
    }

    const response = await createEndpoint(registration.body.token, 'One too many');

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('ENDPOINT_LIMIT_REACHED');
  });

  test('generates distinct endpoint tokens', async () => {
    const registration = await registerUser();
    const first = await createEndpoint(registration.body.token, 'First');
    const second = await createEndpoint(registration.body.token, 'Second');

    expect(first.body.endpoint.token).not.toBe(second.body.endpoint.token);
  });
});
