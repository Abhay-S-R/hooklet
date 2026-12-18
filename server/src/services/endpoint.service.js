const mongoose = require('mongoose');
const Endpoint = require('../models/Endpoint');
const AppError = require('../utils/AppError');
const { generateEndpointToken } = require('../utils/token');
const realtime = require('./realtime');

const REQUEST_COLLECTION = 'capturedrequests';

function endpointLimit() {
  const limit = Number.parseInt(process.env.MAX_ENDPOINTS_PER_USER || '10', 10);
  return Number.isInteger(limit) && limit > 0 ? limit : 10;
}

async function create(userId, { name }) {
  if ((await Endpoint.countDocuments({ owner: userId })) >= endpointLimit()) {
    throw new AppError(
      409,
      'ENDPOINT_LIMIT_REACHED',
      `You can create up to ${endpointLimit()} endpoints`,
    );
  }

  return Endpoint.create({ owner: userId, name, token: generateEndpointToken() });
}

async function listOwned(userId) {
  return Endpoint.aggregate([
    { $match: { owner: new mongoose.Types.ObjectId(userId) } },
    {
      $lookup: {
        from: REQUEST_COLLECTION,
        localField: '_id',
        foreignField: 'endpoint',
        as: 'capturedRequests',
      },
    },
    { $set: { requestCount: { $size: '$capturedRequests' } } },
    { $project: { capturedRequests: 0 } },
    { $sort: { createdAt: -1, _id: -1 } },
  ]);
}

async function getOwned(userId, endpointId) {
  const endpoint = await Endpoint.findOne({ _id: endpointId, owner: userId }).lean();
  if (!endpoint) throw new AppError(404, 'NOT_FOUND', 'Endpoint not found');
  return endpoint;
}

async function renameOwned(userId, endpointId, { name }) {
  const endpoint = await Endpoint.findOneAndUpdate(
    { _id: endpointId, owner: userId },
    { $set: { name } },
    { returnDocument: 'after', runValidators: true },
  ).lean();

  if (!endpoint) throw new AppError(404, 'NOT_FOUND', 'Endpoint not found');
  return endpoint;
}

async function deleteOwned(userId, endpointId) {
  await getOwned(userId, endpointId);
  await mongoose.connection
    .collection(REQUEST_COLLECTION)
    .deleteMany({ endpoint: new mongoose.Types.ObjectId(endpointId) });
  await Endpoint.deleteOne({ _id: endpointId, owner: userId });

  try {
    realtime.emitToEndpoint(endpointId.toString(), 'endpoint:deleted', {
      endpointId: endpointId.toString(),
    });
  } catch (error) {
    console.error('Endpoint deletion notification failed:', error.message);
  }
}

module.exports = { create, listOwned, getOwned, renameOwned, deleteOwned };
