import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { __resetRateLimitForTests } from "../../src/middleware/rate-limit.js";
import { appendStoredApplication } from "../../src/store/applications.js";
import { makeRole } from "../fixtures/role.js";
import { withTempApplicationsLog } from "../helpers/temp.js";

vi.mock("../../src/loaders/jobs.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/loaders/jobs.js")>();
  return {
    ...actual,
    getRoleById: vi.fn(),
    getOpenRoles: vi.fn(),
    loadJobs: vi.fn(),
  };
});

import { getOpenRoles, getRoleById, loadJobs } from "../../src/loaders/jobs.js";

const mockedGetRoleById = vi.mocked(getRoleById);
const mockedGetOpenRoles = vi.mocked(getOpenRoles);
const mockedLoadJobs = vi.mocked(loadJobs);

describe("HTTP app", () => {
  let tempLog: ReturnType<typeof withTempApplicationsLog>;
  let previousMax: string | undefined;
  let previousWindow: string | undefined;

  beforeEach(() => {
    tempLog = withTempApplicationsLog();
    __resetRateLimitForTests();
    previousMax = process.env.RATE_LIMIT_MAX;
    previousWindow = process.env.RATE_LIMIT_WINDOW_MS;
    process.env.DEMO_MODE = "1";

    const roles = [makeRole()];
    mockedLoadJobs.mockReturnValue(roles);
    mockedGetOpenRoles.mockReturnValue(roles);
    mockedGetRoleById.mockImplementation((id) => roles.find((r) => r.id === id));
  });

  afterEach(() => {
    tempLog.restore();
    __resetRateLimitForTests();
    if (previousMax === undefined) delete process.env.RATE_LIMIT_MAX;
    else process.env.RATE_LIMIT_MAX = previousMax;
    if (previousWindow === undefined) delete process.env.RATE_LIMIT_WINDOW_MS;
    else process.env.RATE_LIMIT_WINDOW_MS = previousWindow;
    delete process.env.TRUST_PROXY;
    delete process.env.DEMO_MODE;
    delete process.env.ADMIN_TOKEN;
  });

  it("serves health, landing, and admin JSON", async () => {
    await appendStoredApplication({
      receipt_id: "app_http_1",
      submitted_at: "2026-01-01T10:00:00.000Z",
      company: "Northbeam Studio",
      role_id: "senior-fullstack",
      role_title: "Senior Fullstack Engineer",
      full_name: "HTTP Candidate",
      email: "http@example.com",
      links: [],
      summary: "HTTP admin fixture",
      cv_markdown: "# CV\n\nEnough markdown for preview rendering here.",
      answers: [],
      challenge_response: null,
      consent_accepted: true,
    });

    const app = createApp();
    const health = await app.request("http://localhost/health");
    expect(health.status).toBe(200);
    await expect(health.json()).resolves.toMatchObject({
      ok: true,
      service: "hire-mcp",
      kv: "memory",
    });

    const landing = await app.request("http://localhost/");
    expect(landing.status).toBe(200);
    expect(await landing.text()).toContain("Northbeam");

    const adminHtml = await app.request("http://localhost/admin/applications");
    expect(adminHtml.status).toBe(200);
    expect(await adminHtml.text()).toContain("HTTP Candidate");

    const adminJson = await app.request("http://localhost/admin/applications.json");
    expect(adminJson.status).toBe(200);
    const payload = (await adminJson.json()) as Array<{ receipt_id: string }>;
    expect(payload[0]?.receipt_id).toBe("app_http_1");
  });

  it("updates admin status/notes and validates bad requests", async () => {
    await appendStoredApplication({
      receipt_id: "app_http_2",
      submitted_at: "2026-01-01T11:00:00.000Z",
      company: "Northbeam Studio",
      role_id: "senior-fullstack",
      role_title: "Senior Fullstack Engineer",
      full_name: "Mutable Candidate",
      email: "mutable@example.com",
      links: [],
      summary: "Mutable fixture",
      cv_markdown: "# CV\n\nEnough markdown for preview rendering here.",
      answers: [],
      challenge_response: null,
      consent_accepted: true,
    });

    const app = createApp();

    const badStatus = await app.request("http://localhost/admin/applications/status.json", {
      method: "POST",
      body: new URLSearchParams({ receipt_id: "app_http_2", status: "nope" }),
    });
    expect(badStatus.status).toBe(400);

    const missing = await app.request("http://localhost/admin/applications/status.json", {
      method: "POST",
      body: new URLSearchParams({ receipt_id: "missing", status: "interview" }),
    });
    expect(missing.status).toBe(400);

    const okStatus = await app.request("http://localhost/admin/applications/status.json", {
      method: "POST",
      body: new URLSearchParams({ receipt_id: "app_http_2", status: "interview" }),
    });
    expect(okStatus.status).toBe(200);
    await expect(okStatus.json()).resolves.toEqual({ ok: true });

    const tooLong = await app.request("http://localhost/admin/applications/notes.json", {
      method: "POST",
      body: new URLSearchParams({
        receipt_id: "app_http_2",
        notes: "x".repeat(5001),
      }),
    });
    expect(tooLong.status).toBe(400);

    const notes = await app.request("http://localhost/admin/applications/notes.json", {
      method: "POST",
      body: new URLSearchParams({
        receipt_id: "app_http_2",
        notes: "schedule screen",
      }),
    });
    expect(notes.status).toBe(200);

    const listed = await app.request("http://localhost/admin/applications.json");
    const payload = (await listed.json()) as Array<{
      receipt_id: string;
      status: string;
      notes: string;
    }>;
    expect(payload[0]).toMatchObject({
      receipt_id: "app_http_2",
      status: "interview",
      notes: "schedule screen",
    });
  });

  it("rate-limits /mcp", async () => {
    process.env.RATE_LIMIT_MAX = "1";
    process.env.RATE_LIMIT_WINDOW_MS = "60000";
    process.env.TRUST_PROXY = "1";
    process.env.DEMO_MODE = "1";
    __resetRateLimitForTests();

    const app = createApp();
    const headers = { "x-forwarded-for": "203.0.113.10" };

    const first = await app.request("http://localhost/mcp", {
      method: "POST",
      headers,
      body: "{}",
    });
    expect(first.status).not.toBe(429);

    const second = await app.request("http://localhost/mcp", {
      method: "POST",
      headers,
      body: "{}",
    });
    expect(second.status).toBe(429);
    await expect(second.json()).resolves.toMatchObject({
      error: "Rate limit exceeded",
      retry_after_sec: expect.any(Number),
    });
  });
});
