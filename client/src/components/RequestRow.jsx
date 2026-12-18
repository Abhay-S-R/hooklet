function formatTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value));
}

export default function RequestRow({ request, selected, onSelect }) {
  return (
    <button
      type="button"
      className={`request-row${selected ? ' request-row-selected' : ''}`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <span className={`method-tag method-${request.method.toLowerCase()}`}>{request.method}</span>
      <span className="request-row-main">
        <span className="request-path">{request.url}</span>
        <span className="request-preview">{request.bodyPreview || 'No body'}</span>
      </span>
      <span className="request-row-meta">
        <span>{formatTime(request.receivedAt)}</span>
        <span>{request.size} B</span>
      </span>
    </button>
  );
}
