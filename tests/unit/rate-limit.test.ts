import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetRateLimitForTests,
  checkRateLimit,
  clientIpFromHeaders,
} from "../../src/middleware/rate-limit.js";

describe("rate-limit", () => {
  beforeEach(() => {
    __resetRateLimitForTests();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    __resetRateLimitForTests();
  });

  it("allows traffic until max, then returns retryAfterSec", () => {
    expect(checkRateLimit("ip-a", { max: 2, windowMs: 60_000 })).toEqual({ ok: true });
    expect(checkRateLimit("ip-a", { max: 2, windowMs: 60_000 })).toEqual({ ok: true });
    expect(checkRateLimit("ip-a", { max: 2, windowMs: 60_000 })).toEqual({
      ok: false,
      retryAfterSec: 60,
    });
  });

  it("resets the window after windowMs", () => {
    expect(checkRateLimit("ip-b", { max: 1, windowMs: 10_000 })).toEqual({ ok: true });
    expect(checkRateLimit("ip-b", { max: 1, windowMs: 10_000 }).ok).toBe(false);

    vi.advanceTimersByTime(10_001);
    expect(checkRateLimit("ip-b", { max: 1, windowMs: 10_000 })).toEqual({ ok: true });
  });

  it("extracts client IP from proxy headers", () => {
    expect(
      clientIpFromHeaders(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" })),
    ).toBe("1.2.3.4");
    expect(clientIpFromHeaders(new Headers({ "cf-connecting-ip": "9.9.9.9" }))).toBe(
      "9.9.9.9",
    );
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "8.8.8.8" }))).toBe("8.8.8.8");
    expect(clientIpFromHeaders(new Headers(), "fallback")).toBe("fallback");
  });
});
