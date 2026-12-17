import mongoose from 'mongoose';

const requestLogSchema = new mongoose.Schema(
  {
    requestId: { type: String, required: true, index: true },
    timestamp: { type: Number, required: true, index: true },
    timeFormatted: { type: String, required: true },
    method: { type: String, required: true },
    url: { type: String, required: true },
    backendId: { type: String, required: true, index: true },
    statusCode: { type: Number, required: true },
    latencyMs: { type: Number, required: true },
    clientIp: { type: String, required: true },
    retried: { type: Boolean, default: false },
    error: { type: String, default: null }
  },
  {
    collection: 'request_logs',
    versionKey: false
  }
);

export const RequestLog =
  mongoose.models.RequestLog || mongoose.model('RequestLog', requestLogSchema);
