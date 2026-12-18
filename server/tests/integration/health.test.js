const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/app');

describe('GET /api/health', () => {
  test('reports that the server is ready and includes the database state', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok',
      db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    });
  });
});

test('unknown API routes return a normalized JSON 404', async () => {
  const response = await request(app).get('/api/missing');

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found',
    },
  });
});
