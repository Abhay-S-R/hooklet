const CapturedRequest = require('../models/CapturedRequest');
const AppError = require('../utils/AppError');
const { decodeCursor, encodeCursor } = require('../utils/cursor');
const { escapeRegExp } = require('../utils/escapeRegExp');
const { buildBodyView } = require('./bodyView.service');
const endpointService = require('./endpoint.service');
const realtime = require('./realtime');

function requestSummary(item) {
  return {
    id: item._id.toString(),
    method: item.method,
    url: item.url,
    contentType: item.contentType,
    size: item.size,
    receivedAt: item.receivedAt,
    bodyPreview: item.bodyEncoding === 'base64' ? '[binary body]' : item.body.slice(0, 160),
  };
}

function buildFilterQuery(endpointId, filters) {
  const query = { endpoint: endpointId };
  const conjunction = [];

  if (filters.method?.length) query.method = { $in: filters.method };

  if (filters.from || filters.to) {
    query.receivedAt = {};
    if (filters.from) query.receivedAt.$gte = filters.from;
    if (filters.to) query.receivedAt.$lte = filters.to;
  }

  if (filters.q) {
    const search = new RegExp(escapeRegExp(filters.q), 'i');
    conjunction.push({
      $or: [
        { url: search },
        { body: search, bodyEncoding: 'utf8' },
        { 'headers.value': search },
      ],
    });
  }

  if (filters.cursor) {
    const cursor = decodeCursor(filters.cursor);
    conjunction.push({
      $or: [
        { receivedAt: { $lt: cursor.receivedAt } },
        { receivedAt: cursor.receivedAt, _id: { $lt: cursor._id } },
      ],
    });
  }

  if (conjunction.length) query.$and = conjunction;
  return query;
}

function parseQuery(url) {
  try {
    const parsed = new URL(url, 'http://hooklet.local');
    return Array.from(parsed.searchParams, ([name, value]) => ({ name, value }));
  } catch (_error) {
    return [];
  }
}

async function listOwned(userId, endpointId, filters) {
  const endpoint = await endpointService.getOwned(userId, endpointId);
  const limit = filters.limit || 50;
  const found = await CapturedRequest.find(
    buildFilterQuery(endpoint._id, filters),
  )
    .sort({ receivedAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();
  const hasMore = found.length > limit;
  const page = hasMore ? found.slice(0, limit) : found;

  return {
    requests: page.map(requestSummary),
    nextCursor: hasMore ? encodeCursor(page[page.length - 1]) : null,
  };
}

async function getOwned(userId, endpointId, requestId) {
  const endpoint = await endpointService.getOwned(userId, endpointId);
  const item = await CapturedRequest.findOne({
    _id: requestId,
    endpoint: endpoint._id,
  }).lean();
  if (!item) throw new AppError(404, 'NOT_FOUND', 'Request not found');

  return {
    id: item._id.toString(),
    endpointId: endpoint._id.toString(),
    method: item.method,
    url: item.url,
    headers: item.headers,
    query: parseQuery(item.url),
    body: item.body,
    bodyEncoding: item.bodyEncoding,
    contentType: item.contentType,
    size: item.size,
    ip: item.ip,
    receivedAt: item.receivedAt,
    bodyView: buildBodyView(item),
  };
}

async function notifyEndpoint(endpointId, event, data) {
  try {
    realtime.emitToEndpoint(endpointId.toString(), event, data);
  } catch (error) {
    console.error(`Request ${event} notification failed:`, error.message);
  }
}

async function clearOwned(userId, endpointId) {
  const endpoint = await endpointService.getOwned(userId, endpointId);
  await CapturedRequest.deleteMany({ endpoint: endpoint._id });
  await notifyEndpoint(endpoint._id, 'request:cleared', {
    endpointId: endpoint._id.toString(),
  });
}

async function deleteOwned(userId, endpointId, requestId) {
  const endpoint = await endpointService.getOwned(userId, endpointId);
  const deleted = await CapturedRequest.findOneAndDelete({
    _id: requestId,
    endpoint: endpoint._id,
  }).lean();
  if (!deleted) throw new AppError(404, 'NOT_FOUND', 'Request not found');

  await notifyEndpoint(endpoint._id, 'request:deleted', {
    endpointId: endpoint._id.toString(),
    requestId: deleted._id.toString(),
  });
}

module.exports = {
  listOwned,
  getOwned,
  clearOwned,
  deleteOwned,
  buildFilterQuery,
  parseQuery,
};
