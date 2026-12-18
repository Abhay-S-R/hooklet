import { apiRequest } from './client';

export async function listEndpoints(token) {
  return (await apiRequest('/api/endpoints', { token })).endpoints;
}

export async function createEndpoint(token, name) {
  return (await apiRequest('/api/endpoints', { token, method: 'POST', body: { name } }))
    .endpoint;
}

export async function getEndpoint(token, endpointId) {
  return (await apiRequest(`/api/endpoints/${endpointId}`, { token })).endpoint;
}

export async function renameEndpoint(token, endpointId, name) {
  return (
    await apiRequest(`/api/endpoints/${endpointId}`, {
      token,
      method: 'PATCH',
      body: { name },
    })
  ).endpoint;
}

export async function deleteEndpoint(token, endpointId) {
  return apiRequest(`/api/endpoints/${endpointId}`, { token, method: 'DELETE' });
}
