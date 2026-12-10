import { afterEach, describe, expect, it } from "vitest";
import { checkAdminAccess, isDemoMode } from "../../src/middleware/admin-auth.js";

describe("admin auth", () => {
  const previous = {
    demo: process.env.DEMO_MODE,
    token: process.env.ADMIN_TOKEN,
    nodeEnv: process.env.NODE_ENV,
  };

  afterEach(() => {
    if (previous.demo === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = previous.demo;
    if (previous.token === undefined) delete process.env.ADMIN_TOKEN;
    else process.env.ADMIN_TOKEN = previous.token;
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
  });

  it("opens admin in demo mode", () => {
    process.env.DEMO_MODE = "1";
    delete process.env.ADMIN_TOKEN;
    expect(isDemoMode()).toBe(true);
    expect(checkAdminAccess(new Headers()).ok).toBe(true);
  });

  it("requires a matching token when ADMIN_TOKEN is set", () => {
    delete process.env.DEMO_MODE;
    process.env.ADMIN_TOKEN = "secret";
    expect(checkAdminAccess(new Headers()).ok).toBe(false);
    expect(
      checkAdminAccess(new Headers({ authorization: "Bearer secret" })),
    ).toEqual({ ok: true, mode: "token" });
    expect(
      checkAdminAccess(new Headers({ "x-admin-token": "secret" })),
    ).toEqual({ ok: true, mode: "token" });
    expect(checkAdminAccess(new Headers(), "secret")).toEqual({
      ok: true,
      mode: "token",
    });
  });

  it("returns 503 in production when neither demo nor token is set", () => {
    delete process.env.DEMO_MODE;
    delete process.env.ADMIN_TOKEN;
    process.env.NODE_ENV = "production";
    const access = checkAdminAccess(new Headers());
    expect(access.ok).toBe(false);
    if (!access.ok) expect(access.status).toBe(503);
  });
});
