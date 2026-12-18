import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AppRoutes } from './App';

const authMocks = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
  getCurrentUser: vi.fn(),
}));
const endpointMocks = vi.hoisted(() => ({
  listEndpoints: vi.fn(),
  createEndpoint: vi.fn(),
  getEndpoint: vi.fn(),
  renameEndpoint: vi.fn(),
  deleteEndpoint: vi.fn(),
}));
const requestMocks = vi.hoisted(() => ({
  listRequests: vi.fn(),
  getRequest: vi.fn(),
  deleteRequest: vi.fn(),
  clearRequests: vi.fn(),
}));

vi.mock('./api/auth', () => authMocks);
vi.mock('./api/endpoints', () => endpointMocks);
vi.mock('./api/requests', () => requestMocks);
vi.mock('socket.io-client', () => ({
  io: () => ({
    on() {},
    emit(event, _endpointId, acknowledge) {
      if (event === 'endpoint:join') acknowledge?.({ ok: true });
    },
    connect() {},
    disconnect() {},
  }),
}));

const endpoint = {
  id: '64b000000000000000000001',
  name: 'Payments sandbox',
  token: 'capture-token',
  url: 'http://localhost:5000/hook/capture-token',
  requestCount: 2,
};

function renderApp(path = '/') {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  authMocks.getCurrentUser.mockResolvedValue({ user: { id: 'user-1', email: 'dev@example.com' } });
  endpointMocks.listEndpoints.mockResolvedValue([endpoint]);
  endpointMocks.createEndpoint.mockImplementation(async (_token, name) => ({
    ...endpoint,
    id: '64b000000000000000000002',
    name,
  }));
  endpointMocks.getEndpoint.mockImplementation(async (_token, id) => ({
    ...endpoint,
    id,
    name: id.endsWith('2') ? 'Orders staging' : endpoint.name,
  }));
  endpointMocks.renameEndpoint.mockImplementation(async (_token, _id, name) => ({
    ...endpoint,
    name,
  }));
  endpointMocks.deleteEndpoint.mockResolvedValue(null);
  requestMocks.listRequests.mockResolvedValue({ requests: [], nextCursor: null });
  requestMocks.getRequest.mockResolvedValue(null);
  requestMocks.deleteRequest.mockResolvedValue(null);
  requestMocks.clearRequests.mockResolvedValue(null);
});

afterEach(cleanup);

describe('authentication and protected routing', () => {
  test('redirects unauthenticated users from protected pages to sign in', async () => {
    renderApp('/endpoints/64b000000000000000000001');
    expect(await screen.findByRole('heading', { name: 'Sign in to Hooklet' })).toBeInTheDocument();
  });

  test('registers an account, persists the session, and opens the dashboard', async () => {
    const user = userEvent.setup();
    authMocks.register.mockResolvedValue({
      token: 'new-jwt',
      user: { id: 'user-2', email: 'new@example.com' },
    });
    endpointMocks.listEndpoints.mockResolvedValue([]);
    renderApp('/register');

    await user.type(screen.getByLabelText('Email address'), 'new@example.com');
    await user.type(screen.getByLabelText('Password'), 'a-long-password');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Endpoint desk' })).toBeInTheDocument();
    expect(localStorage.getItem('hooklet.session')).toContain('new-jwt');
    expect(authMocks.register).toHaveBeenCalledWith({
      email: 'new@example.com',
      password: 'a-long-password',
    });
  });

  test('shows login errors without revealing or losing the form', async () => {
    const user = userEvent.setup();
    authMocks.login.mockRejectedValue(new Error('Invalid email or password'));
    renderApp('/login');
    await user.type(screen.getByLabelText('Email address'), 'dev@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByLabelText('Email address')).toHaveValue('dev@example.com');
  });
});

describe('endpoint dashboard workflow', () => {
  beforeEach(() => {
    localStorage.setItem(
      'hooklet.session',
      JSON.stringify({ token: 'valid-jwt', user: { id: 'user-1', email: 'dev@example.com' } }),
    );
  });

  test('creates an endpoint and opens its request inspector', async () => {
    const user = userEvent.setup();
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Payments sandbox' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Endpoint name'), 'Orders staging');
    await user.click(screen.getByRole('button', { name: 'Create endpoint' }));
    await waitFor(() =>
      expect(endpointMocks.createEndpoint).toHaveBeenCalledWith('valid-jwt', 'Orders staging'),
    );
    expect(await screen.findByRole('heading', { name: 'Orders staging' })).toBeInTheDocument();
  });

  test('renames an endpoint and confirms deletion', async () => {
    const user = userEvent.setup();
    renderApp('/');
    await screen.findByRole('link', { name: 'Payments sandbox' });
    await user.click(screen.getByRole('button', { name: 'Rename Payments sandbox' }));
    const card = screen.getByRole('button', { name: 'Save' }).closest('article');
    const renameInput = within(card).getByLabelText('Endpoint name');
    await user.clear(renameInput);
    await user.type(renameInput, 'Payments production');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(endpointMocks.renameEndpoint).toHaveBeenCalledWith(
        'valid-jwt',
        endpoint.id,
        'Payments production',
      ),
    );

    await user.click(within(card).getByRole('button', { name: 'Delete Payments production' }));
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'permanently deletes its captured request history',
    );
    await user.click(screen.getByRole('button', { name: 'Delete endpoint' }));
    await waitFor(() =>
      expect(endpointMocks.deleteEndpoint).toHaveBeenCalledWith('valid-jwt', endpoint.id),
    );
  });
});
