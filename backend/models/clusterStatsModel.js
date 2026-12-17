import mongoose from 'mongoose';

const backendNodeStatSchema = new mongoose.Schema(
  {
    totalRequests: { type: Number, default: 0 },
    successfulRequests: { type: Number, default: 0 },
    failedRequests: { type: Number, default: 0 },
    avgResponseTimeMs: { type: Number, default: 15 }
  },
  { _id: false }
);

const clusterStatsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    totalRequests: { type: Number, default: 0 },
    successfulRequests: { type: Number, default: 0 },
    failedRequests: { type: Number, default: 0 },
    retriedRequests: { type: Number, default: 0 },
    rateLimitedRequests: { type: Number, default: 0 },
    statusCodes: {
      '2xx': { type: Number, default: 0 },
      '3xx': { type: Number, default: 0 },
      '4xx': { type: Number, default: 0 },
      '5xx': { type: Number, default: 0 }
    },
    backendStats: {
      type: Map,
      of: backendNodeStatSchema,
      default: {}
    },
    updatedAt: { type: Date, default: Date.now }
  },
  {
    collection: 'cluster_stats',
    versionKey: false
  }
);

export const ClusterStats =
  mongoose.models.ClusterStats || mongoose.model('ClusterStats', clusterStatsSchema);
