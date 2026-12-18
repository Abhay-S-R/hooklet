import { useState } from 'react';
import { Link } from 'react-router-dom';

export default function EndpointCard({ endpoint, onRename, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(endpoint.name);
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    setError('');
    try {
      await onRename(endpoint.id, name);
      setEditing(false);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <article className="endpoint-card">
      <div className="endpoint-card-top">
        <span className="endpoint-symbol" aria-hidden="true">
          ↗
        </span>
        <span className="count-chip">{endpoint.requestCount || 0} requests</span>
      </div>
      {editing ? (
        <form className="rename-form" onSubmit={save}>
          <label className="sr-only" htmlFor={`rename-${endpoint.id}`}>
            Endpoint name
          </label>
          <input
            id={`rename-${endpoint.id}`}
            value={name}
            maxLength={60}
            required
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" className="button button-primary button-small">
            Save
          </button>
          <button
            type="button"
            className="button button-quiet button-small"
            onClick={() => {
              setName(endpoint.name);
              setEditing(false);
            }}
          >
            Cancel
          </button>
          {error && <span className="inline-error">{error}</span>}
        </form>
      ) : (
        <>
          <Link className="endpoint-name" to={`/endpoints/${endpoint.id}`}>
            {endpoint.name}
          </Link>
          <p className="endpoint-url" title={endpoint.url}>
            {endpoint.url}
          </p>
          <div className="endpoint-card-actions">
            <Link className="text-button" to={`/endpoints/${endpoint.id}`}>
              Open request feed
            </Link>
            <button
              type="button"
              className="icon-button"
              aria-label={`Rename ${endpoint.name}`}
              onClick={() => setEditing(true)}
            >
              Rename
            </button>
            <button
              type="button"
              className="icon-button danger-text"
              aria-label={`Delete ${endpoint.name}`}
              onClick={() => onDelete(endpoint)}
            >
              Delete
            </button>
          </div>
        </>
      )}
    </article>
  );
}
