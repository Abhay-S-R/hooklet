import BodyViewer from './BodyViewer';
import CopyButton from './CopyButton';
import { buildRequestCurl } from '../utils/curl';
import { addUniqueRowKeys } from '../utils/uniqueRows';

function time(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' }).format(
    new Date(value),
  );
}

function DataTable({ rows, empty }) {
  if (!rows?.length) return <p className="detail-empty">{empty}</p>;
  return (
    <div className="table-scroll">
      <table className="detail-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          {addUniqueRowKeys(rows).map(({ name, value, key }) => (
            <tr key={key}>
              <td>{name}</td>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function RequestDetail({ request, onDelete, deleting, error }) {
  if (!request)
    return (
      <aside className="detail-pane detail-empty-state">
        <span className="empty-glyph" aria-hidden="true">
          ⌁
        </span>
        <h2>Select a request</h2>
        <p>Choose an item from the stream to inspect its headers, query parameters, and body.</p>
      </aside>
    );
  return (
    <aside className="detail-pane">
      <div className="detail-header">
        <div>
          <span className={`method-tag method-${request.method.toLowerCase()}`}>
            {request.method}
          </span>
          <h2>Request details</h2>
        </div>
        <div className="detail-actions">
          <CopyButton
            value={buildRequestCurl(request)}
            title="Copies captured headers too; review credentials before sharing."
          >
            Copy as cURL
          </CopyButton>
          <button
            type="button"
            className="button button-danger button-small"
            onClick={() => onDelete(request)}
            disabled={deleting}
          >
            Delete
          </button>
        </div>
      </div>
      <p className="detail-url">{request.url}</p>
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
      <p className="detail-time">
        Received {time(request.receivedAt)} · {request.size} bytes ·{' '}
        {request.ip || 'IP unavailable'}
      </p>
      <section className="detail-section">
        <h3>Query parameters</h3>
        <DataTable rows={request.query} empty="No query parameters." />
      </section>
      <section className="detail-section">
        <h3>Headers</h3>
        <DataTable rows={request.headers} empty="No headers captured." />
      </section>
      <BodyViewer request={request} />
    </aside>
  );
}
