const { randomBytes } = require('node:crypto');

function generateEndpointToken() {
  return randomBytes(16).toString('base64url');
}

module.exports = { generateEndpointToken };
