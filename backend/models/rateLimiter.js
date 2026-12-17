/**
 * Token Bucket Rate Limiter
 * Protects backends from traffic spikes, brute-force requests, and denial-of-service attempts.
 */
export class TokenBucketRateLimiter {
  constructor(options = {}) {
    this.capacity = options.maxBurst || 80;
    this.refillRatePerSec = (options.tokensPerInterval || 60) / ((options.intervalMs || 10000) / 1000);
    this.buckets = new Map();

    // Clean up stale IP records every 60 seconds
    setInterval(() => this.cleanup(), 60000).unref();
  }

  isAllowed(ip) {
    const now = Date.now();
    let bucket = this.buckets.get(ip);

    if (!bucket) {
      bucket = { tokens: this.capacity, lastRefill: now };
      this.buckets.set(ip, bucket);
    } else {
      // Calculate refilled tokens
      const elapsedSeconds = (now - bucket.lastRefill) / 1000;
      bucket.tokens = Math.min(this.capacity, bucket.tokens + elapsedSeconds * this.refillRatePerSec);
      bucket.lastRefill = now;
    }

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return { allowed: true, remaining: Math.floor(bucket.tokens) };
    }

    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.ceil((1 - bucket.tokens) / this.refillRatePerSec)
    };
  }

  cleanup() {
    const cutoff = Date.now() - 120000; // 2 minutes inactivity
    for (const [ip, bucket] of this.buckets.entries()) {
      if (bucket.lastRefill < cutoff) {
        this.buckets.delete(ip);
      }
    }
  }
}
