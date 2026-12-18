import { describe, expect, test } from 'vitest';
import { buildRequestCurl, buildWebhookCurl } from './curl';

describe('PowerShell cURL helpers', () => {
  test('builds a ready-to-run example for a webhook URL', () => {
    const command = buildWebhookCurl("http://localhost:5000/hook/it's-a-token");

    expect(command).toContain("--url 'http://localhost:5000/hook/it''s-a-token'");
    expect(command).toContain('--data-raw \'{"event":"example"}\'');
  });

  test('rebuilds a captured request while omitting transport-managed headers', () => {
    const command = buildRequestCurl({
      method: 'POST',
      url: '/hook/token?source=demo',
      headers: [
        { name: 'Host', value: 'localhost:5000' },
        { name: 'Content-Length', value: '2' },
        { name: 'X-Repeat', value: 'one' },
        { name: 'X-Repeat', value: "it's two" },
      ],
      body: '{}',
      bodyEncoding: 'utf8',
    });

    expect(command).toContain("--url 'http://localhost:5000/hook/token?source=demo'");
    expect(command).toContain("--header 'X-Repeat: one'");
    expect(command).toContain("--header 'X-Repeat: it''s two'");
    expect(command).toContain("--data-raw '{}' ".trim());
    expect(command).not.toContain('Content-Length');
  });

  test('does not pretend a base64-stored binary body is UTF-8 data', () => {
    const command = buildRequestCurl({
      method: 'POST',
      url: '/hook/token',
      headers: [{ name: 'Host', value: 'localhost:5000' }],
      body: 'AAEC',
      bodyEncoding: 'base64',
    });

    expect(command).toContain('Binary body omitted');
    expect(command).not.toContain("--data-raw 'AAEC'");
  });
});
