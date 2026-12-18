import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import CopyButton from './CopyButton';

const writeText = vi.fn();

beforeEach(() => {
  writeText.mockReset();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
});

afterEach(cleanup);

describe('copy action', () => {
  test('copies the supplied value and gives a temporary confirmation', async () => {
    render(<CopyButton value="https://example.test/hook/demo">Copy URL</CopyButton>);

    fireEvent.click(screen.getByRole('button', { name: 'Copy URL' }));

    expect(writeText).toHaveBeenCalledWith('https://example.test/hook/demo');
    expect(await screen.findByRole('status')).toHaveTextContent('Copied to clipboard.');
  });

  test('shows feedback when clipboard access is unavailable', async () => {
    writeText.mockRejectedValue(new Error('Clipboard permission denied'));
    render(<CopyButton value="payload">Copy body</CopyButton>);

    fireEvent.click(screen.getByRole('button', { name: 'Copy body' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Could not copy to clipboard.');
    expect(screen.getByRole('button', { name: 'Copy failed' })).toBeInTheDocument();
  });
});
