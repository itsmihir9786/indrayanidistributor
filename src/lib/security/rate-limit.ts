interface RateLimitBucket {
  count: number;
  resetAt: number;
}

interface FailureLockBucket {
  count: number;
  firstFailedAt: number;
  lockedUntil: number | null;
}

const buckets = new Map<string, RateLimitBucket>();
const failureLocks = new Map<string, FailureLockBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || '127.0.0.1';
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);

  // Periodic cleanup to avoid unbounded map growth
  if (buckets.size > 5000) {
    for (const [k, v] of Array.from(buckets.entries())) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function getFailureLockStatus(
  key: string,
  now = Date.now()
): { locked: boolean; retryAfterSeconds: number } {
  const entry = failureLocks.get(key);
  if (!entry || !entry.lockedUntil) {
    return { locked: false, retryAfterSeconds: 0 };
  }
  if (entry.lockedUntil <= now) {
    failureLocks.delete(key);
    return { locked: false, retryAfterSeconds: 0 };
  }
  return {
    locked: true,
    retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
  };
}

export function recordFailedAttempt(
  key: string,
  maxFailures = 5,
  windowMs = 15 * 60_000,
  lockMs = 15 * 60_000,
  now = Date.now()
): { locked: boolean; retryAfterSeconds: number } {
  if (failureLocks.size > 5000) {
    for (const [k, v] of Array.from(failureLocks.entries())) {
      if (v.lockedUntil && v.lockedUntil <= now) failureLocks.delete(k);
      else if (!v.lockedUntil && v.firstFailedAt + windowMs <= now) failureLocks.delete(k);
    }
  }

  const prev = failureLocks.get(key);
  if (!prev || (prev.lockedUntil && prev.lockedUntil <= now) || prev.firstFailedAt + windowMs <= now) {
    failureLocks.set(key, { count: 1, firstFailedAt: now, lockedUntil: null });
    return { locked: false, retryAfterSeconds: 0 };
  }

  const count = prev.count + 1;
  if (count >= maxFailures) {
    const lockedUntil = now + lockMs;
    failureLocks.set(key, { count, firstFailedAt: prev.firstFailedAt, lockedUntil });
    return { locked: true, retryAfterSeconds: Math.ceil(lockMs / 1000) };
  }

  failureLocks.set(key, { count, firstFailedAt: prev.firstFailedAt, lockedUntil: null });
  return { locked: false, retryAfterSeconds: 0 };
}

export function clearFailedAttempts(key: string): void {
  failureLocks.delete(key);
}
