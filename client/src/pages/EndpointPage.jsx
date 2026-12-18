import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteEndpoint, getEndpoint } from '../api/endpoints';
import AppFrame from '../components/AppFrame';
import ConfirmDialog from '../components/ConfirmDialog';
import ConnectionBadge from '../components/ConnectionBadge';
import CopyButton from '../components/CopyButton';
import FilterBar from '../components/FilterBar';
import RequestDetail from '../components/RequestDetail';
import RequestRow from '../components/RequestRow';
import { useAuth } from '../context/AuthContext';
import { useEndpointRequests } from '../hooks/useEndpointRequests';
import { buildWebhookCurl } from '../utils/curl';

export default function EndpointPage() {
  const { endpointId } = useParams();
  const navigate = useNavigate();
  const { token } = useAuth();
  const [endpoint, setEndpoint] = useState(null);
  const [endpointError, setEndpointError] = useState('');
  const [filters, setFilters] = useState({ methods: [], from: '', to: '', q: '' });
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const feed = useEndpointRequests(endpointId, filters);

  useEffect(() => {
    let active = true;
    getEndpoint(token, endpointId)
      .then((data) => {
        if (active) setEndpoint(data);
      })
      .catch((error) => {
        if (active) setEndpointError(error.message);
      });
    return () => {
      active = false;
    };
  }, [token, endpointId]);

  useEffect(() => {
    if (feed.endpointDeleted) navigate('/', { replace: true });
  }, [feed.endpointDeleted, navigate]);

  async function confirmAction() {
    setBusy(true);
    setActionError('');
    try {
      if (confirm?.type === 'clear') {
        await feed.clear();
      } else if (confirm?.type === 'request') {
        await feed.removeRequest(confirm.request.id);
      } else if (confirm?.type === 'endpoint') {
        await deleteEndpoint(token, endpointId);
        navigate('/', { replace: true });
        return;
      }
      setConfirm(null);
    } catch (error) {
      setActionError(error.message);
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  const dialog = confirm && (
    <ConfirmDialog
      title={
        confirm.type === 'clear'
          ? 'Clear all requests?'
          : confirm.type === 'endpoint'
            ? `Delete “${endpoint?.name}”?`
            : 'Delete this request?'
      }
      confirmLabel={confirm.type === 'clear' ? 'Clear history' : 'Delete'}
      busy={busy}
      onCancel={() => setConfirm(null)}
      onConfirm={confirmAction}
    >
      <p>
        {confirm.type === 'clear'
          ? 'This removes every captured request for this endpoint.'
          : confirm.type === 'endpoint'
            ? 'The endpoint and all of its captured requests will be permanently deleted.'
            : 'This captured request will be permanently removed.'}
      </p>
    </ConfirmDialog>
  );

  if (endpointError)
    return (
      <AppFrame>
        <main className="page-width endpoint-error">
          <Link to="/" className="back-link">
            ← Endpoints
          </Link>
          <p role="alert" className="notice notice-error">
            {endpointError}
          </p>
        </main>
      </AppFrame>
    );
  if (!endpoint)
    return (
      <AppFrame>
        <main className="page-width loading-copy">Loading endpoint…</main>
      </AppFrame>
    );

  return (
    <AppFrame compact>
      <main className="inspector page-width">
        <div className="inspector-breadcrumb">
          <Link to="/">← Endpoint desk</Link>
          <span>/</span>
          <span>{endpoint.name}</span>
        </div>
        <section className="inspector-heading">
          <div className="inspector-title">
            <span className="endpoint-symbol" aria-hidden="true">
              ↗
            </span>
            <div>
              <p className="eyebrow">Capture endpoint</p>
              <h1>{endpoint.name}</h1>
            </div>
          </div>
          <ConnectionBadge state={feed.connectionState} />
          <div className="endpoint-url-box">
            <span className="url-label">Webhook URL</span>
            <code>{endpoint.url}</code>
            <div className="url-actions">
              <CopyButton value={endpoint.url}>Copy URL</CopyButton>
              <CopyButton value={buildWebhookCurl(endpoint.url)}>Copy cURL</CopyButton>
            </div>
            <span className="url-note">Send any HTTP method to this address to capture it.</span>
          </div>
          <div className="inspector-actions">
            <button
              type="button"
              className="button button-quiet button-small"
              onClick={() => setConfirm({ type: 'clear' })}
              disabled={!feed.requests.length}
            >
              Clear history
            </button>
            <button
              type="button"
              className="button button-danger button-small"
              onClick={() => setConfirm({ type: 'endpoint' })}
            >
              Delete endpoint
            </button>
          </div>
        </section>
        <p className="retention-note">
          By default, Hooklet keeps the latest 200 requests per endpoint for up to 7 days.
        </p>
        {actionError && (
          <p role="alert" className="notice notice-error">
            {actionError}
          </p>
        )}
        <FilterBar onApply={setFilters} />
        {feed.error && (
          <p role="alert" className="notice notice-error">
            {feed.error}
          </p>
        )}
        {feed.newCount > 0 && (
          <button type="button" className="new-request-banner" onClick={() => feed.refresh()}>
            {feed.newCount} new {feed.newCount === 1 ? 'request' : 'requests'} arrived while filters
            were active. Refresh results.
          </button>
        )}
        <div className="inspector-grid">
          <section className="request-stream" aria-label="Captured requests">
            <div className="stream-heading">
              <div>
                <h2>Request stream</h2>
                <p>{feed.requests.length} shown</p>
              </div>
              <button type="button" className="text-button" onClick={() => feed.refresh()}>
                Refresh
              </button>
            </div>
            {feed.loading ? (
              <p className="loading-copy">Loading requests…</p>
            ) : feed.requests.length ? (
              <div className="request-list">
                {feed.requests.map((item) => (
                  <RequestRow
                    key={item.id}
                    request={item}
                    selected={feed.selectedRequest?.id === item.id}
                    onSelect={() => feed.selectRequest(item.id)}
                  />
                ))}
                {feed.nextCursor && (
                  <button
                    type="button"
                    className="button button-quiet load-more"
                    onClick={feed.loadMore}
                    disabled={feed.loadingMore}
                  >
                    {feed.loadingMore ? 'Loading…' : 'Load older requests'}
                  </button>
                )}
              </div>
            ) : (
              <div className="stream-empty">
                <span className="empty-glyph" aria-hidden="true">
                  ⌁
                </span>
                <h3>
                  {filters.methods.length || filters.q || filters.from || filters.to
                    ? 'No matching requests'
                    : 'Waiting for a request'}
                </h3>
                <p>
                  {filters.methods.length || filters.q || filters.from || filters.to
                    ? 'Try changing or resetting your filters.'
                    : 'Send a request to the webhook URL above. It will appear here as soon as it arrives.'}
                </p>
              </div>
            )}
          </section>
          <RequestDetail
            request={feed.selectedRequest}
            onDelete={(request) => setConfirm({ type: 'request', request })}
            deleting={busy}
            error={feed.detailError}
          />
        </div>
      </main>
      {dialog}
    </AppFrame>
  );
}
