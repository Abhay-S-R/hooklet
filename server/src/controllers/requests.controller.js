const requestService = require('../services/request.service');

async function list(req, res) {
  const result = await requestService.listOwned(
    req.user.id,
    req.validated.params.endpointId,
    req.validated.query,
  );
  res.status(200).json(result);
}

async function detail(req, res) {
  const item = await requestService.getOwned(
    req.user.id,
    req.validated.params.endpointId,
    req.validated.params.requestId,
  );
  res.status(200).json({ request: item });
}

async function clear(req, res) {
  await requestService.clearOwned(req.user.id, req.validated.params.endpointId);
  res.status(204).end();
}

async function remove(req, res) {
  await requestService.deleteOwned(
    req.user.id,
    req.validated.params.endpointId,
    req.validated.params.requestId,
  );
  res.status(204).end();
}

module.exports = { list, detail, clear, remove };
