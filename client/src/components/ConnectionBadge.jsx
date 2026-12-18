const labels = {
  connected: 'Live',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  disconnected: 'Offline',
};

export default function ConnectionBadge({ state }) {
  return (
    <span className={`connection-badge connection-${state}`} aria-live="polite">
      <span className="connection-dot" aria-hidden="true" />
      {labels[state] || labels.disconnected}
    </span>
  );
}
