const http = require('node:http');
const { randomUUID } = require('node:crypto');
const request = require('supertest');
const { io: createSocket } = require('socket.io-client');
const app = require('../../src/app');
const realtime = require('../../src/services/realtime');
const {
  connectTestDatabase,
  clearTestDatabase,
  disconnectTestDatabase,
} = require('../helpers/database');

let httpServer;
let socketUrl;
const clients = new Set();

beforeAll(async () => {
  await connectTestDatabase();
  httpServer = http.createServer(app);
  realtime.init(httpServer);
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  socketUrl = `http://127.0.0.1:${httpServer.address().port}`;
});

afterEach(async () => {
  for (const client of clients) client.disconnect();
  clients.clear();
  await clearTestDatabase();
});

afterAll(async () => {
  await realtime.close();
  await disconnectTestDatabase();
});

async function registerUser(email = `${randomUUID()}@example.com`) {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ email, password: 'a-long-test-password' });
  return response.body;
}

async function createEndpoint(token, name = 'Socket test endpoint') {
  const response = await request(app)
    .post('/api/endpoints')
    .set('Authorization', `Bearer ${token}`)
    .send({ name });
  return response.body.endpoint;
}

function connectSocket(auth = {}) {
  const socket = createSocket(socketUrl, {
    auth,
    autoConnect: false,
    transports: ['websocket'],
  });
  clients.add(socket);

  const connected = new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
  socket.connect();
  return connected;
}

function acknowledge(socket, event, ...args) {
  return new Promise((resolve, reject) => {
    socket.timeout(1500).emit(event, ...args, (error, response) => {
      if (error) return reject(error);
      return resolve(response);
    });
  });
}

function nextEvent(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for ${event}`));
    }, 1500);
    const onEvent = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, onEvent);
  });
}

async function expectNoEvent(socket, event, operation) {
  let received = false;
  const onEvent = () => {
    received = true;
  };
  socket.on(event, onEvent);
  await operation();
  await new Promise((resolve) => setTimeout(resolve, 75));
  socket.off(event, onEvent);
  expect(received).toBe(false);
}

describe('Socket.IO authentication and endpoint rooms', () => {
  test('rejects missing and invalid handshake JWTs', async () => {
    for (const auth of [{}, { token: 'not-a-jwt' }]) {
      const socket = createSocket(socketUrl, {
        auth,
        autoConnect: false,
        transports: ['websocket'],
      });
      clients.add(socket);
      const connectionError = new Promise((resolve) =>
        socket.once('connect_error', resolve),
      );
      socket.connect();

      const error = await connectionError;
      expect(error.message).toBe('Authentication required');
    }
  });

  test('allows an owned endpoint room and denies another user’s endpoint', async () => {
    const owner = await registerUser();
    const otherUser = await registerUser();
    const ownedEndpoint = await createEndpoint(owner.token);
    const otherEndpoint = await createEndpoint(otherUser.token);
    const socket = await connectSocket({ token: owner.token });

    await expect(acknowledge(socket, 'endpoint:join', ownedEndpoint.id)).resolves.toEqual({
      ok: true,
      endpointId: ownedEndpoint.id,
    });
    await expect(acknowledge(socket, 'endpoint:join', otherEndpoint.id)).resolves.toEqual({
      ok: false,
    });
    await expect(acknowledge(socket, 'endpoint:join', 'invalid-id')).resolves.toEqual({
      ok: false,
    });
  });

  test('emits a new request summary after capture without including full headers or body', async () => {
    const owner = await registerUser();
    const endpoint = await createEndpoint(owner.token);
    const socket = await connectSocket({ token: owner.token });
    await acknowledge(socket, 'endpoint:join', endpoint.id);
    const event = nextEvent(socket, 'request:new');

    const capture = await request(app)
      .post(`/hook/${endpoint.token}`)
      .set('X-Private-Test-Header', 'header value')
      .send('captured payload');
    const payload = await event;

    expect(capture.status).toBe(200);
    expect(payload).toMatchObject({
      id: capture.body.id,
      method: 'POST',
      size: Buffer.byteLength('captured payload'),
    });
    expect(payload).toHaveProperty('bodyPreview', 'captured payload');
    expect(payload).not.toHaveProperty('body');
    expect(payload).not.toHaveProperty('headers');
    expect(payload).not.toHaveProperty('ip');
  });

  test('emits request deletion and clear notifications to authorized room members', async () => {
    const owner = await registerUser();
    const endpoint = await createEndpoint(owner.token);
    const socket = await connectSocket({ token: owner.token });
    await acknowledge(socket, 'endpoint:join', endpoint.id);

    const capture = await request(app).post(`/hook/${endpoint.token}`).send('one');
    const deletedEvent = nextEvent(socket, 'request:deleted');
    const deleted = await request(app)
      .delete(`/api/endpoints/${endpoint.id}/requests/${capture.body.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    await expect(deletedEvent).resolves.toEqual({
      endpointId: endpoint.id,
      requestId: capture.body.id,
    });
    expect(deleted.status).toBe(204);

    const clearedEvent = nextEvent(socket, 'request:cleared');
    const cleared = await request(app)
      .delete(`/api/endpoints/${endpoint.id}/requests`)
      .set('Authorization', `Bearer ${owner.token}`);
    await expect(clearedEvent).resolves.toEqual({ endpointId: endpoint.id });
    expect(cleared.status).toBe(204);
  });

  test('emits endpoint deletion and removes joined sockets from its room', async () => {
    const owner = await registerUser();
    const endpoint = await createEndpoint(owner.token);
    const socket = await connectSocket({ token: owner.token });
    await acknowledge(socket, 'endpoint:join', endpoint.id);
    const deletedEvent = nextEvent(socket, 'endpoint:deleted');

    const response = await request(app)
      .delete(`/api/endpoints/${endpoint.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    await expect(deletedEvent).resolves.toEqual({ endpointId: endpoint.id });
    expect(response.status).toBe(204);

    await expectNoEvent(socket, 'request:new', async () => {
      realtime.emitToEndpoint(endpoint.id, 'request:new', { id: 'should-not-arrive' });
    });
  });

  test('leaves the endpoint room when requested', async () => {
    const owner = await registerUser();
    const endpoint = await createEndpoint(owner.token);
    const socket = await connectSocket({ token: owner.token });
    await acknowledge(socket, 'endpoint:join', endpoint.id);
    await expect(acknowledge(socket, 'endpoint:leave', endpoint.id)).resolves.toEqual({
      ok: true,
      endpointId: endpoint.id,
    });

    await expectNoEvent(socket, 'request:new', async () => {
      realtime.emitToEndpoint(endpoint.id, 'request:new', { id: 'should-not-arrive' });
    });
  });
});
