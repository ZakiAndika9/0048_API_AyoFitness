import { fail } from '../utils/response.js';

// Per-process IP protection; DB resend cooldown remains authoritative across workers.
// Do not enable Express trust proxy unless only a trusted proxy can reach this server.
export function createPasswordResetRateLimit({ limit = 10, windowMs = 15 * 60 * 1000, now = Date.now } = {}) {
  const buckets = new Map();
  return (req, res, next) => {
    const time = now();
    for (const [key, bucket] of buckets) if (bucket.until <= time) buckets.delete(key);
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    let bucket = buckets.get(key);
    if (!bucket) {
      // Bound memory without evicting active limits during address floods.
      if (buckets.size >= 10000) return fail(res, 429, 'Terlalu banyak permintaan. Coba lagi nanti.');
      bucket = { count: 0, until: time + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count++;
    if (bucket.count > limit) {
      res.set('Retry-After', String(Math.ceil((bucket.until - time) / 1000)));
      return fail(res, 429, 'Terlalu banyak permintaan. Coba lagi nanti.');
    }
    return next();
  };
}
