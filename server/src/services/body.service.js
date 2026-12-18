function decodeBody(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.alloc(0);
  const text = bytes.toString('utf8');

  if (Buffer.from(text, 'utf8').equals(bytes)) {
    return { body: text, bodyEncoding: 'utf8' };
  }

  return { body: bytes.toString('base64'), bodyEncoding: 'base64' };
}

module.exports = { decodeBody };
