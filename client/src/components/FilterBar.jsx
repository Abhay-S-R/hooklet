import { useState } from 'react';

const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export default function FilterBar({ onApply }) {
  const [draft, setDraft] = useState({ methods: [], from: '', to: '', q: '' });
  function toggleMethod(method) {
    setDraft((current) => ({
      ...current,
      methods: current.methods.includes(method)
        ? current.methods.filter((item) => item !== method)
        : [...current.methods, method],
    }));
  }
  function submit(event) {
    event.preventDefault();
    onApply(draft);
  }
  function reset() {
    const empty = { methods: [], from: '', to: '', q: '' };
    setDraft(empty);
    onApply(empty);
  }

  return (
    <form className="filter-bar" onSubmit={submit}>
      <label className="filter-search">
        <span className="sr-only">Search URL, headers, or body</span>
        <span aria-hidden="true">⌕</span>
        <input
          placeholder="Search URL, headers, or body"
          value={draft.q}
          maxLength={120}
          onChange={(event) => setDraft({ ...draft, q: event.target.value })}
        />
      </label>
      <fieldset className="method-filters">
        <legend>Method</legend>
        {methods.map((method) => (
          <label
            key={method}
            className={draft.methods.includes(method) ? 'method-filter active' : 'method-filter'}
          >
            <input
              type="checkbox"
              checked={draft.methods.includes(method)}
              onChange={() => toggleMethod(method)}
            />
            {method}
          </label>
        ))}
      </fieldset>
      <div className="date-filters">
        <label>
          From
          <input
            type="datetime-local"
            value={draft.from}
            onChange={(event) => setDraft({ ...draft, from: event.target.value })}
          />
        </label>
        <label>
          To
          <input
            type="datetime-local"
            value={draft.to}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })}
          />
        </label>
      </div>
      <div className="filter-actions">
        <button type="submit" className="button button-primary button-small">
          Apply filters
        </button>
        <button type="button" className="text-button" onClick={reset}>
          Reset
        </button>
      </div>
    </form>
  );
}
