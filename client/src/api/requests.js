import { apiRequest } from './client';

function queryString(filters, cursor) {
  const query = new URLSearchParams();
  query.set('limit', '30');
  for (const method of filters.methods || []) query.append('method', method);
  if (filters.from) query.set('from', new Date(filters.from).toISOString());
  if (filters.to) query.set('to', new Date(filters.to).toISOString());
  if (filters.q?.trim()) query.set('q', filters.q.trim());
  if (cursor) query.set('cursor', cursor);
  return query.toString();
}

export async function listRequests(token, endpointId, filters = {}, cursor) {
  const query = queryString(filters, cursor);
  return apiRequest(`/api/endpoints/${endpointId}/requests?${query}`, { token });
}

export async function getRequest(token, endpointId, requestId) {
  return (
    await apiRequest(`/api/endpoints/${endpointId}/requests/${requestId}`, { token })
  ).request;
}

export async function deleteRequest(token, endpointId, requestId) {
  return apiRequest(`/api/endpoints/${endpointId}/requests/${requestId}`, {
    token,
    method: 'DELETE',
  });
}

export async function clearRequests(token, endpointId) {
  return apiRequest(`/api/endpoints/${endpointId}/requests`, {
    token,
    method: 'DELETE',
  });
}
