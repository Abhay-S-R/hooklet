function buildBodyView({ body = '', bodyEncoding = 'utf8', contentType = '' }) {
  if (body.length === 0) return { kind: 'empty' };
  if (bodyEncoding === 'base64') return { kind: 'binary' };

  const normalizedType = contentType.toLowerCase();
  if (normalizedType.includes('json')) {
    try {
      return { kind: 'json', value: JSON.parse(body) };
    } catch (error) {
      return { kind: 'unparseable', error: error.message };
    }
  }

  if (normalizedType.includes('application/x-www-form-urlencoded')) {
    const fields = [];
    for (const [name, value] of new URLSearchParams(body)) fields.push({ name, value });
    return { kind: 'form', fields };
  }

  if (normalizedType.startsWith('multipart/')) return { kind: 'multipart' };
  return { kind: 'text' };
}

module.exports = { buildBodyView };
