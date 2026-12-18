const mongoose = require('mongoose');

const retentionDays = Number.parseInt(process.env.RETENTION_DAYS || '7', 10);
const retentionSeconds =
  (Number.isInteger(retentionDays) && retentionDays > 0 ? retentionDays : 7) * 24 * 60 * 60;

const headerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    value: { type: String, required: true },
  },
  { _id: false },
);

const capturedRequestSchema = new mongoose.Schema({
  endpoint: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Endpoint',
    required: true,
  },
  method: { type: String, required: true },
  url: { type: String, required: true },
  headers: { type: [headerSchema], default: [] },
  body: { type: String, default: '' },
  bodyEncoding: { type: String, enum: ['utf8', 'base64'], default: 'utf8' },
  contentType: { type: String, default: '' },
  size: { type: Number, min: 0, required: true },
  ip: { type: String, default: '' },
  receivedAt: { type: Date, default: Date.now, required: true },
});

capturedRequestSchema.index({ endpoint: 1, receivedAt: -1, _id: -1 });
capturedRequestSchema.index({ receivedAt: 1 }, { expireAfterSeconds: retentionSeconds });

module.exports = mongoose.model('CapturedRequest', capturedRequestSchema);
