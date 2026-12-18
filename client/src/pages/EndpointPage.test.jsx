import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import EndpointPage from './EndpointPage';

const endpointApi = vi.hoisted(() => ({ getEndpoint: vi.fn(), deleteEndpoint: vi.fn() }));
const requestApi = vi.hoisted(() => ({
  listRequests: vi.fn(),
  getRequest: vi.fn(),
  deleteRequest: vi.fn(),
  clearRequests: vi.fn(),
}));
const socketState = vi.hoisted(() => ({ clients: [] }));

vi.mock('../api/endpoints', () => endpointApi);
vi.mock('../api/requests', () => requestApi);
vi.mock('../api/auth', () => ({
  getCurrentUser: vi.fn(async () => ({ user: { id: 'user-1', email: 'dev@example.com' } })),
  login: vi.fn(),
  register: vi.fn(),
}));
vi.mock('socket.io-client', () => ({
  io: () => {
    const handlers = {};
    const socket = {
      handlers,
      on: (event, handler) => {
        handlers[event] = handler;
      },
      emit: vi.fn((event, endpointId, acknowledge) => {
        if (event === 'endpoint:join') acknowledge?.({ ok: true, endpointId });
      }),
      connect: () => handlers.connect?.(),
      disconnect: vi.fn(),
      fire: (event, payload) => handlers[event]?.(payload),
    };
    socketState.clients.push(socket);
    return socket;
  },
}));

const endpoint = {
  id: '64b000000000000000000001',
  name: 'Payments sandbox',
  token: 'capture-token',
  url: 'http://localhost:5000/hook/capture-token',
};
const firstRequest = {
  id: '64b000000000000000000011',
  method: 'POST',
  url: '/hook/capture-token?source=demo',
  contentType: 'application/json',
  size: 34,
  receivedAt: '2026-12-18T10:00:00.000Z',
  bodyPreview: '{"event":"payment.created"}',
};

function renderEndpoint() {
  localStorage.setItem(
    'hooklet.session',
    JSON.stringify({ token: 'valid-jwt', user: { id: 'user-1', email: 'dev@example.com' } }),
  );
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[`/endpoints/${endpoint.id}`]}>
        <Routes>
          <Route path="/endpoints/:endpointId" element={<EndpointPage />} />
          <Route path="/" element={<p>Endpoint desk</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  socketState.clients.length = 0;
  endpointApi.getEndpoint.mockResolvedValue(endpoint);
  endpointApi.deleteEndpoint.mockResolvedValue(null);
  requestApi.listRequests.mockResolvedValue({ requests: [firstRequest], nextCursor: null });
  requestApi.getRequest.mockResolvedValue({
    ...firstRequest,
    endpointId: endpoint.id,
    ip: '127.0.0.1',
    headers: [
      { name: 'Content-Type', value: 'application/json' },
      { name: 'X-Repeat', value: 'one' },
      { name: 'X-Repeat', value: 'two' },
    ],
    query: [
      { name: 'source', value: 'demo' },
      { name: 'source', value: 'second' },
    ],
    body: '<img src=x onerror=alert(1)>',
    bodyView: { kind: 'text', body: '<img src=x onerror=alert(1)>' },
  });
  requestApi.deleteRequest.mockResolvedValue(null);
  requestApi.clearRequests.mockResolvedValue(null);
});

afterEach(cleanup);

describe('endpoint request inspector', () => {
  test('shows endpoint details, selects requests, and renders captured payload as inert text', async () => {
    const user = userEvent.setup();
    renderEndpoint();
    expect(await screen.findByRole('heading', { name: 'Payments sandbox' })).toBeInTheDocument();
    expect(screen.getByText(endpoint.url)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /POST.*source=demo/s })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /POST.*source=demo/s }));
    expect(await screen.findByRole('heading', { name: 'Request details' })).toBeInTheDocument();
    expect(screen.getAllByText('X-Repeat')).toHaveLength(2);
    expect(screen.getAllByText('source')).toHaveLength(2);
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Raw' }));
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  });

  test('prepends live requests once and shows a refresh banner while filters are active', async () => {
    const user = userEvent.setup();
    requestApi.listRequests
      .mockResolvedValueOnce({ requests: [firstRequest], nextCursor: null })
      .mockResolvedValueOnce({ requests: [], nextCursor: null });
    renderEndpoint();
    await screen.findByRole('button', { name: /POST.*source=demo/s });
    const socket = socketState.clients[0];
    const liveRequest = {
      ...firstRequest,
      id: '64b000000000000000000012',
      method: 'GET',
      url: '/hook/capture-token?live=1',
    };
    socket.fire('request:new', liveRequest);
    socket.fire('request:new', liveRequest);
    expect(await screen.findByRole('button', { name: /GET.*live=1/s })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /GET.*live=1/s })).toHaveLength(1);

    await user.type(
      screen.getByRole('textbox', { name: 'Search URL, headers, or body' }),
      'never-match',
    );
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => expect(screen.getByText('No matching requests')).toBeInTheDocument());
    socket.fire('request:new', { ...liveRequest, id: '64b000000000000000000013' });
    expect(
      await screen.findByRole('button', {
        name: '1 new request arrived while filters were active. Refresh results.',
      }),
    ).toBeInTheDocument();
  });

  test('applies filters, loads another page, and confirms clear history', async () => {
    const user = userEvent.setup();
    requestApi.listRequests
      .mockResolvedValueOnce({ requests: [firstRequest], nextCursor: 'next-page' })
      .mockResolvedValueOnce({ requests: [], nextCursor: null })
      .mockResolvedValueOnce({ requests: [], nextCursor: null });
    renderEndpoint();
    await screen.findByRole('button', { name: /POST.*source=demo/s });
    await user.click(screen.getByRole('button', { name: 'Load older requests' }));
    await waitFor(() =>
      expect(requestApi.listRequests).toHaveBeenCalledWith(
        'valid-jwt',
        endpoint.id,
        expect.any(Object),
        'next-page',
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Clear history' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('removes every captured request');
    await user.click(within(dialog).getByRole('button', { name: 'Clear history' }));
    await waitFor(() =>
      expect(requestApi.clearRequests).toHaveBeenCalledWith('valid-jwt', endpoint.id),
    );
  });

  test('sends method and date filters to the request API', async () => {
    const user = userEvent.setup();
    requestApi.listRequests
      .mockResolvedValueOnce({ requests: [firstRequest], nextCursor: null })
      .mockResolvedValueOnce({ requests: [], nextCursor: null });
    renderEndpoint();
    await screen.findByRole('button', { name: /POST.*source=demo/s });

    await user.click(screen.getByLabelText('GET'));
    await user.type(
      screen.getByRole('textbox', { name: 'Search URL, headers, or body' }),
      'evt_123',
    );
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-18T09:00' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-18T17:00' } });
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));

    await waitFor(() =>
      expect(requestApi.listRequests).toHaveBeenLastCalledWith('valid-jwt', endpoint.id, {
        methods: ['GET'],
        from: '2026-12-18T09:00',
        to: '2026-12-18T17:00',
        q: 'evt_123',
      }),
    );
    expect(await screen.findByText('No matching requests')).toBeInTheDocument();
  });

  test('confirms request and endpoint deletion', async () => {
    const user = userEvent.setup();
    renderEndpoint();
    await user.click(await screen.findByRole('button', { name: /POST.*source=demo/s }));
    await user.click(await screen.findByRole('button', { name: 'Delete', exact: true }));
    const requestDialog = screen.getByRole('dialog');
    expect(requestDialog).toHaveTextContent('captured request will be permanently removed');
    await user.click(within(requestDialog).getByRole('button', { name: 'Delete', exact: true }));
    await waitFor(() =>
      expect(requestApi.deleteRequest).toHaveBeenCalledWith(
        'valid-jwt',
        endpoint.id,
        firstRequest.id,
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Delete endpoint' }));
    const endpointDialog = screen.getByRole('dialog');
    expect(endpointDialog).toHaveTextContent('endpoint and all of its captured requests');
    await user.click(within(endpointDialog).getByRole('button', { name: 'Delete', exact: true }));
    await waitFor(() =>
      expect(endpointApi.deleteEndpoint).toHaveBeenCalledWith('valid-jwt', endpoint.id),
    );
    expect(await screen.findByText('Endpoint desk')).toBeInTheDocument();
  });

  test('rejoins its room and merges missed requests after a socket reconnect', async () => {
    const missedRequest = {
      ...firstRequest,
      id: '64b000000000000000000019',
      method: 'PATCH',
      url: '/after-reconnect',
    };
    requestApi.listRequests
      .mockResolvedValueOnce({ requests: [firstRequest], nextCursor: null })
      .mockResolvedValueOnce({ requests: [missedRequest, firstRequest], nextCursor: null });
    renderEndpoint();
    await screen.findByRole('button', { name: /POST.*source=demo/s });
    const socket = socketState.clients[0];
    socket.fire('disconnect');
    socket.fire('connect');

    expect(socket.emit).toHaveBeenCalledWith('endpoint:join', endpoint.id, expect.any(Function));
    expect(
      await screen.findByRole('button', { name: /PATCH.*after-reconnect/s }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /POST.*source=demo/s })).toHaveLength(1);
  });
});
