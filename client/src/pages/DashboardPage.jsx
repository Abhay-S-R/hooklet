import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppFrame from '../components/AppFrame';
import ConfirmDialog from '../components/ConfirmDialog';
import EndpointCard from '../components/EndpointCard';
import { useEndpoints } from '../hooks/useEndpoints';

export default function DashboardPage() {
  const navigate = useNavigate();
  const { endpoints, loading, error, create, rename, remove } = useEndpoints();
  const [name, setName] = useState('');
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  async function handleCreate(event) {
    event.preventDefault();
    setFormError('');
    try {
      const endpoint = await create(name);
      setName('');
      navigate(`/endpoints/${endpoint.id}`);
    } catch (requestError) {
      setFormError(requestError.message);
    }
  }

  async function confirmDelete() {
    setBusy(true);
    try {
      await remove(deleteTarget.id);
      setDeleteTarget(null);
    } catch (requestError) {
      setFormError(requestError.message);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppFrame>
      <main className="dashboard page-width">
        <section className="page-intro">
          <div>
            <p className="eyebrow">Your workspace</p>
            <h1>Endpoint desk</h1>
            <p className="muted">
              Create a private URL for an integration, then inspect every request it sends.
            </p>
          </div>
          <div className="workspace-count">
            <strong>{endpoints.length}</strong>
            <span>active endpoints</span>
          </div>
        </section>

        <section className="create-panel">
          <div>
            <h2>New endpoint</h2>
            <p>Give this capture URL a name you’ll recognize.</p>
          </div>
          <form className="create-form" onSubmit={handleCreate}>
            <label className="sr-only" htmlFor="endpoint-name">
              Endpoint name
            </label>
            <input
              id="endpoint-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Payments sandbox"
              maxLength={60}
              required
            />
            <button type="submit" className="button button-primary" disabled={!name.trim()}>
              Create endpoint
            </button>
          </form>
          {formError && (
            <p role="alert" className="inline-error">
              {formError}
            </p>
          )}
        </section>

        <section className="endpoint-section">
          <div className="section-heading">
            <div>
              <h2>Endpoints</h2>
              <p>Each endpoint keeps its own request history.</p>
            </div>
          </div>
          {error && (
            <p role="alert" className="notice notice-error">
              {error}
            </p>
          )}
          {loading ? (
            <p className="loading-copy">Loading endpoints…</p>
          ) : endpoints.length ? (
            <div className="endpoint-grid">
              {endpoints.map((endpoint) => (
                <EndpointCard
                  key={endpoint.id}
                  endpoint={endpoint}
                  onRename={rename}
                  onDelete={setDeleteTarget}
                />
              ))}
            </div>
          ) : (
            <div className="empty-panel">
              <span className="empty-glyph" aria-hidden="true">
                ↳
              </span>
              <h3>No endpoints yet</h3>
              <p>
                Create one above. Hooklet will give you a unique URL that is ready to receive
                requests.
              </p>
            </div>
          )}
        </section>
        <footer className="page-footer">
          <span>Hooklet</span>
          <span>Webhook requests, made inspectable.</span>
        </footer>
      </main>
      {deleteTarget && (
        <ConfirmDialog
          title={`Delete “${deleteTarget.name}”?`}
          confirmLabel="Delete endpoint"
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
        >
          <p>This also permanently deletes its captured request history.</p>
        </ConfirmDialog>
      )}
    </AppFrame>
  );
}
