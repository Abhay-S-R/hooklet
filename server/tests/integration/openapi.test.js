const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const yaml = require('js-yaml');
const app = require('../../src/app');

const openapiPath = path.join(__dirname, '../../src/openapi.yaml');
const openapi = yaml.load(fs.readFileSync(openapiPath, 'utf8'));

describe('OpenAPI documentation', () => {
  test('documents the routes that are mounted by the Express app', () => {
    expect(openapi.openapi).toBe('3.0.3');
    expect(openapi.paths['/api/health']?.get).toBeDefined();
    expect(openapi.paths['/api/auth/register']?.post).toBeDefined();
    expect(openapi.paths['/api/auth/login']?.post).toBeDefined();
    expect(openapi.paths['/api/auth/me']?.get.security).toEqual([{ bearerAuth: [] }]);
    expect(openapi.paths['/api/endpoints']?.get).toBeDefined();
    expect(openapi.paths['/api/endpoints']?.post).toBeDefined();
    expect(openapi.paths['/api/endpoints/{id}']?.delete).toBeDefined();
    expect(openapi.paths['/api/endpoints/{endpointId}/requests']?.get).toBeDefined();
    expect(openapi.paths['/api/endpoints/{endpointId}/requests']?.delete).toBeDefined();
    expect(openapi.paths['/api/endpoints/{endpointId}/requests/{requestId}']?.get).toBeDefined();
    expect(openapi.paths['/api/endpoints/{endpointId}/requests/{requestId}']?.delete).toBeDefined();
    expect(openapi.paths['/hook/{token}']?.post.security).toEqual([]);
    expect(openapi.paths['/api/requests']).toBeUndefined();
    expect(openapi.paths['/health']).toBeUndefined();
  });

  test('serves Swagger UI at both documented entry points', async () => {
    for (const url of ['/swagger-ui.html', '/swagger', '/swagger/']) {
      const response = await request(app).get(url).redirects(1);
      expect(response.status, url).toBe(200);
      expect(response.text).toContain('Hooklet API documentation');
      expect(response.text).toContain('swagger-ui-init.js');
    }
  });

  test('serves the UI assets and generated OpenAPI initializer', async () => {
    const initializer = await request(app).get('/swagger-ui-init.js');
    expect(initializer.status).toBe(200);
    expect(initializer.text).toContain('"/api/endpoints/{endpointId}/requests"');
    expect(initializer.text).toContain('"/hook/{token}"');

    const stylesheet = await request(app).get('/swagger-ui.css');
    const bundle = await request(app).get('/swagger-ui-bundle.js');
    expect(stylesheet.status).toBe(200);
    expect(bundle.status).toBe(200);
  });
});
