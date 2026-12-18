import { useState } from 'react';
import CopyButton from './CopyButton';
import { addUniqueRowKeys } from '../utils/uniqueRows';

function parsedText(bodyView) {
  switch (bodyView?.kind) {
    case 'json':
      return JSON.stringify(bodyView.value, null, 2);
    case 'form':
      return bodyView.fields.map(({ name, value }) => `${name} = ${value}`).join('\n');
    case 'empty':
      return 'This request has no body.';
    case 'binary':
      return 'Binary body stored as base64.';
    case 'multipart':
      return 'Multipart body captured. File contents are kept as raw text.';
    case 'unparseable':
      return `Could not parse this body as JSON. ${bodyView.error}`;
    default:
      return bodyView?.body || '';
  }
}

export default function BodyViewer({ request }) {
  const [view, setView] = useState('parsed');
  const bodyView = request.bodyView;
  const body = view === 'raw' ? request.body || '' : parsedText(bodyView);
  return (
    <section className="detail-section">
      <div className="section-heading">
        <h3>Body</h3>
        <div className="body-actions">
          <CopyButton
            value={request.body || ''}
            title="Copies the captured raw body. Binary bodies are copied as stored base64."
          >
            Copy raw body
          </CopyButton>
          <fieldset className="segmented-control">
            <legend className="sr-only">Body view</legend>
            <button
              type="button"
              aria-pressed={view === 'parsed'}
              className={view === 'parsed' ? 'selected' : ''}
              onClick={() => setView('parsed')}
            >
              Parsed
            </button>
            <button
              type="button"
              aria-pressed={view === 'raw'}
              className={view === 'raw' ? 'selected' : ''}
              onClick={() => setView('raw')}
            >
              Raw
            </button>
          </fieldset>
        </div>
      </div>
      {view === 'parsed' && bodyView?.kind === 'form' ? (
        <div className="table-scroll body-form-table">
          <table className="detail-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              {addUniqueRowKeys(bodyView.fields).map(({ name, value, key }) => (
                <tr key={key}>
                  <td>{name}</td>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <pre className="body-code">{body || 'This request has no body.'}</pre>
      )}
    </section>
  );
}
