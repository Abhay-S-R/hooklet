const mongoose = require('mongoose');
const Endpoint = require('../models/Endpoint');
const CapturedRequest = require('../models/CapturedRequest');
const AppError = require('../utils/AppError');
const { decodeBody } = require('./body.service');
const realtime = require('./realtime');

function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(value || String(fallback), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function readRawHeaders(rawHeaders = []) {
  const headers = [];
  for (let index = 0; index + 1 < rawHeaders.length; index += 2) {
    headers.push({ name: rawHeaders[index], value: rawHeaders[index + 1] });
  }
  return headers;
}

function summary(request) {
  return {
    id: request._id.toString(),
    method: request.method,
    url: request.url,
    contentType: request.contentType,
    size: request.size,
    receivedAt: request.receivedAt,
    bodyPreview:
      request.bodyEncoding === 'utf8' ? request.body.slice(0, 160) : '[binary body]',
  };
}

async function runBestEffort(label, operation) {
  try {
    await operation();
  } catch (error) {
    console.error(`Webhook capture ${label} failed:`, error.message);
  }
}

async function updateEndpointActivity(endpointId, receivedAt) {
  await Endpoint.updateOne({ _id: endpointId }, { $set: { lastRequestAt: receivedAt } });
}

async function pruneOldRequests(endpointId) {
  const cap = positiveInteger(process.env.MAX_REQUESTS_PER_ENDPOINT, 200);
  const olderRequests = await CapturedRequest.find({ endpoint: endpointId })
    .sort({ receivedAt: -1, _id: -1 })
    .select('_id')
    .skip(cap)
    .lean();

  if (olderRequests.length) {
    await CapturedRequest.deleteMany({
      _id: { $in: olderRequests.map((item) => item._id) },
    });
  }
}

async function capture({ token, method, url, rawHeaders, body, ip, receivedAt = new Date() }) {
  const endpoint = await Endpoint.findOne({ token }).select('_id').lean();
  if (!endpoint) throw new AppError(404, 'NOT_FOUND', 'Webhook endpoint not found');

  const bytes = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
  const decoded = decodeBody(bytes);
  const headers = readRawHeaders(rawHeaders);
  const contentType =
    headers.find((header) => header.name.toLowerCase() === 'content-type')?.value || '';

  const saved = await CapturedRequest.create({
    endpoint: endpoint._id,
    method,
    url,
    headers,
    ...decoded,
    contentType,
    size: bytes.length,
    ip: ip || '',
    receivedAt,
  });

  await runBestEffort('activity update', () =>
    updateEndpointActivity(endpoint._id, receivedAt),
  );
  await runBestEffort('retention pruning', () => pruneOldRequests(endpoint._id));
  await runBestEffort('realtime notification', () =>
    realtime.emitToEndpoint(endpoint._id.toString(), 'request:new', summary(saved)),
  );

  return saved;
}

module.exports = { capture, readRawHeaders };
