import { apiRequest } from './client';

export const register = (credentials) =>
  apiRequest('/api/auth/register', { method: 'POST', body: credentials });

export const login = (credentials) =>
  apiRequest('/api/auth/login', { method: 'POST', body: credentials });

export const getCurrentUser = (token) => apiRequest('/api/auth/me', { token });
