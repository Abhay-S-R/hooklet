const mongoose = require('mongoose');

const endpointSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 60,
    },
    token: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    lastRequestAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

endpointSchema.index({ owner: 1, createdAt: -1 });

module.exports = mongoose.model('Endpoint', endpointSchema);
