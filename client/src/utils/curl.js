function quotePowerShell(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

export function buildWebhookCurl(url) {
  return [
    'curl.exe --request POST',
    `--url ${quotePowerShell(url)}`,
    `--header ${quotePowerShell('Content-Type: application/json')}`,
    `--data-raw ${quotePowerShell('{"event":"example"}')}`,
  ].join(' `\n  ');
}

export function buildRequestCurl(request) {
  const host = request.headers?.find(({ name }) => name.toLowerCase() === 'host')?.value;
  const forwardedProtocol = request.headers
    ?.find(({ name }) => name.toLowerCase() === 'x-forwarded-proto')
    ?.value?.split(',')[0]
    ?.trim()
    ?.toLowerCase();
  const protocol = ['http', 'https'].includes(forwardedProtocol) ? forwardedProtocol : 'http';
  const url = /^https?:\/\//i.test(request.url)
    ? request.url
    : `${protocol}://${host || 'localhost'}${request.url.startsWith('/') ? '' : '/'}${request.url}`;
  const command = [
    `curl.exe --request ${quotePowerShell(request.method)}`,
    `--url ${quotePowerShell(url)}`,
  ];
  const omittedHeaders = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);

  for (const { name, value } of request.headers || []) {
    if (!omittedHeaders.has(name.toLowerCase())) {
      command.push(`--header ${quotePowerShell(`${name}: ${value}`)}`);
    }
  }

  if (request.body && request.bodyEncoding !== 'base64') {
    command.push(`--data-raw ${quotePowerShell(request.body)}`);
  } else if (request.bodyEncoding === 'base64') {
    command.push(
      '# Binary body omitted; use the Raw view to copy its stored base64 representation.',
    );
  }

  return command.join(' `\n  ');
}
