// IP Hash Algorithm (Sticky Sessions)
// Maps the same client IP address consistently to the same backend server

export class IpHashAlgorithm {
  constructor() {
    this.name = 'ip-hash';
  }

  select(backends, request) {
    if (!backends || backends.length === 0) {
      return null;
    }

    // Extract client IP from forwarded header or socket
    const forwarded = request?.headers?.['x-forwarded-for'];
    const ip = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : null) ||
               request?.socket?.remoteAddress ||
               '127.0.0.1';

    // Convert IP string into a deterministic numeric hash
    let hash = 0;
    for (let i = 0; i < ip.length; i++) {
      hash = (hash << 5) - hash + ip.charCodeAt(i);
      hash |= 0; // Keep within 32-bit signed integer range
    }

    // Map hash into a valid server index
    const index = Math.abs(hash) % backends.length;
    return backends[index];
  }
}
