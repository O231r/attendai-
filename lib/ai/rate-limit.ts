/**
 * Small in-memory rate limiter for the Humain route.
 *
 * A single Node process is enough for this app; the limit is a
 * guard against accidental loops in the chat UI and casual abuse,
 * not a billing-level quota. A multi-instance deployment should
 * replace the Map with Redis/Upstash.
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitResult;
  reset(key?: string): void;
}

export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
}): RateLimiter {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return {
    check(key, now = Date.now()) {
      const current = hits.get(key);
      if (!current || current.resetAt <= now) {
        const resetAt = now + options.windowMs;
        hits.set(key, { count: 1, resetAt });
        return {
          allowed: true,
          remaining: Math.max(0, options.limit - 1),
          retryAfterMs: 0,
        };
      }

      if (current.count >= options.limit) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterMs: current.resetAt - now,
        };
      }

      current.count += 1;
      return {
        allowed: true,
        remaining: Math.max(0, options.limit - current.count),
        retryAfterMs: 0,
      };
    },
    reset(key) {
      if (key) hits.delete(key);
      else hits.clear();
    },
  };
}

export const humainLimiter = createRateLimiter({
  limit: 20,
  windowMs: 60 * 60 * 1000,
});
