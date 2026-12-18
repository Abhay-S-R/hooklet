import { useEffect, useState } from 'react';

export default function CopyButton({
  value,
  children = 'Copy',
  className = 'button button-quiet button-small',
  title,
}) {
  const [status, setStatus] = useState('idle');

  useEffect(() => {
    if (status === 'idle') return undefined;
    const timeout = window.setTimeout(() => setStatus('idle'), 1800);
    return () => window.clearTimeout(timeout);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch (_error) {
      setStatus('failed');
    }
  }

  return (
    <span className="copy-control">
      <button type="button" className={className} onClick={copy} title={title}>
        {status === 'copied' ? 'Copied' : status === 'failed' ? 'Copy failed' : children}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {status === 'copied'
          ? 'Copied to clipboard.'
          : status === 'failed'
            ? 'Could not copy to clipboard.'
            : ''}
      </span>
    </span>
  );
}
