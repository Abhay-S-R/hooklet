const captureService = require('../services/capture.service');

async function handle(req, res) {
  const capturedRequest = await captureService.capture({
    token: req.params.token,
    method: req.method,
    url: req.originalUrl,
    rawHeaders: req.rawHeaders,
    body: req.body,
    ip: req.ip,
  });

  res.status(200).json({ received: true, id: capturedRequest._id.toString() });
}

module.exports = { handle };
