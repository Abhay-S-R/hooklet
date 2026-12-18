const endpointService = require('../services/endpoint.service');

function baseUrl(req) {
  const configured = process.env.PUBLIC_BASE_URL;
  return (configured || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
}

function presentEndpoint(endpoint, rootUrl, requestCount = 0) {
  return {
    id: endpoint._id.toString(),
    name: endpoint.name,
    token: endpoint.token,
    url: `${rootUrl}/hook/${endpoint.token}`,
    requestCount,
    lastRequestAt: endpoint.lastRequestAt || null,
    createdAt: endpoint.createdAt,
  };
}

async function create(req, res) {
  const endpoint = await endpointService.create(req.user.id, req.validated.body);
  res.status(201).json({ endpoint: presentEndpoint(endpoint, baseUrl(req)) });
}

async function list(req, res) {
  const endpoints = await endpointService.listOwned(req.user.id);
  res.status(200).json({
    endpoints: endpoints.map((endpoint) =>
      presentEndpoint(endpoint, baseUrl(req), endpoint.requestCount),
    ),
  });
}

async function get(req, res) {
  const endpoint = await endpointService.getOwned(req.user.id, req.validated.params.id);
  res.status(200).json({ endpoint: presentEndpoint(endpoint, baseUrl(req)) });
}

async function rename(req, res) {
  const endpoint = await endpointService.renameOwned(
    req.user.id,
    req.validated.params.id,
    req.validated.body,
  );
  res.status(200).json({ endpoint: presentEndpoint(endpoint, baseUrl(req)) });
}

async function remove(req, res) {
  await endpointService.deleteOwned(req.user.id, req.validated.params.id);
  res.status(204).end();
}

module.exports = { create, list, get, rename, remove };
