interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitOptions {
  windowMs?: number;
  max?: number;
}

/** Simple in-memory IP throttle. Fine for single-instance / free-tier deploys. */
export function checkRateLimit(
  key: string,
  { windowMs = 60_000, max = 30 }: RateLimitOptions = {},
): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }

  if (existing.count >= max) {
    return { ok: false, retryAfterSec: Math.ceil((existing.resetAt - now) / 1000) };
  }

  existing.count += 1;
  return { ok: true };
}

export function clientIpFromHeaders(headers: Headers, fallback = "unknown"): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || fallback;
  return headers.get("cf-connecting-ip") ?? headers.get("x-real-ip") ?? fallback;
}

/** Test helper — do not use in production paths. */
export function __resetRateLimitForTests(): void {
  buckets.clear();
}
