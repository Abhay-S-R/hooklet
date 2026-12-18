const mongoose = require('mongoose');
const AppError = require('./AppError');

function encodeCursor({ receivedAt, _id }) {
  return Buffer.from(
    JSON.stringify({ receivedAt: new Date(receivedAt).toISOString(), _id: _id.toString() }),
  ).toString('base64url');
}

function decodeCursor(cursor) {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const receivedAt = new Date(value.receivedAt);
    if (
      Number.isNaN(receivedAt.getTime()) ||
      !mongoose.isValidObjectId(value._id)
    ) {
      throw new Error('Invalid cursor fields');
    }
    return { receivedAt, _id: new mongoose.Types.ObjectId(value._id) };
  } catch (_error) {
    throw new AppError(400, 'INVALID_CURSOR', 'Invalid request cursor');
  }
}

module.exports = { encodeCursor, decodeCursor };
