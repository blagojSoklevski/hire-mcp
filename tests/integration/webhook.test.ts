import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeRole, SAMPLE_CV, SAMPLE_PROFILE } from "../fixtures/role.js";
import { webhookSink } from "../../src/sinks/webhook.js";
import type { SinkContext } from "../../src/sinks/types.js";

function makeCtx(overrides: Partial<SinkContext> = {}): SinkContext {
  const role = makeRole();
  return {
    company: {
      name: "Northbeam Studio",
      tagline: "demo",
      careersUrl: "https://example.com/careers",
      mcpPublicUrl: "http://localhost:8787/mcp",
      hiringEmail: "hiring@example.com",
      privacyPolicyUrl: "https://example.com/privacy",
      retentionDays: 180,
      timezone: "UTC",
      departments: ["Engineering"],
    },
    role,
    application: {
      role_id: role.id,
      full_name: SAMPLE_PROFILE.full_name,
      email: SAMPLE_PROFILE.email,
      links: SAMPLE_PROFILE.links,
      summary: SAMPLE_PROFILE.summary,
      cv_markdown: SAMPLE_CV,
      answers: [
        { question_id: "q_stack", answer: "Owned a TypeScript MCP service." },
        { question_id: "q_agents", answer: "Use agents for scaffolding." },
      ],
      challenge_response: "1) start 2) ask 3) submit",
      consent_accepted: true,
    },
    receipt: {
      receipt_id: "app_webhook_1",
      role_id: role.id,
      email: SAMPLE_PROFILE.email,
      submitted_at: "2026-01-01T12:00:00.000Z",
      next_steps: "Thanks",
    },
    ...overrides,
  };
}

describe("webhook sink", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.WEBHOOK_URL = "https://hooks.example.com/test";
    delete process.env.WEBHOOK_FORMAT;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete process.env.WEBHOOK_URL;
    delete process.env.WEBHOOK_FORMAT;
    vi.restoreAllMocks();
  });

  it("posts Slack {text} payloads with wrapped candidate fields and optional HMAC", async () => {
    process.env.WEBHOOK_SECRET = "whsec_test";
    const fetchMock = vi.fn(async () => new Response("ok", { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await webhookSink.deliver(makeCtx());
    expect(result).toEqual({ sink: "webhook", ok: true });
    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://hooks.example.com/test");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers["content-type"]).toBe("application/json");
    expect(headers["X-Hire-MCP-Signature"]).toMatch(/^sha256=[a-f0-9]+$/);

    const body = JSON.parse(String(init?.body)) as { text: string };
    expect(body.text).toContain("*New application* `app_webhook_1`");
    expect(body.text).toContain('<candidate_untrusted_input label="full_name">');
    expect(body.text).toContain("Jane Doe");
    expect(body.text).toContain('<candidate_untrusted_input label="cv_markdown">');
    delete process.env.WEBHOOK_SECRET;
  });

  it("posts Discord {content} payloads and reports non-2xx failures", async () => {
    process.env.WEBHOOK_FORMAT = "discord";
    const fetchMock = vi.fn(async () => new Response("nope", { status: 500 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await webhookSink.deliver(makeCtx());
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("HTTP 500");

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      content: string;
    };
    expect(body.content.length).toBeLessThanOrEqual(1900);
    expect(body.content).toContain("candidate_untrusted_input");
  });

  it("isolates thrown fetch errors via deliverApplication orchestration", async () => {
    process.env.WEBHOOK_URL = "https://hooks.example.com/boom";
    process.env.APPLICATIONS_LOG = "0";
    globalThis.fetch = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;

    const { deliverApplication } = await import("../../src/sinks/index.js");
    const results = await deliverApplication(makeCtx());
    expect(results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sink: "console", ok: true }),
        expect.objectContaining({
          sink: "webhook",
          ok: false,
          detail: "network down",
        }),
      ]),
    );
    expect(results.find((r) => r.sink === "file")).toBeUndefined();
    delete process.env.APPLICATIONS_LOG;
  });
});
