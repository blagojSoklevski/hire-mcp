import { createMcpHonoApp } from "@modelcontextprotocol/hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import { getAdminApplicationsPayload, renderApplicationsAdmin } from "./admin.js";
import { renderLandingPage } from "./landing.js";
import { checkRateLimit, clientIpFromHeaders } from "./middleware/rate-limit.js";
import { createHireMcpServer } from "./server.js";
import {
  updateStoredApplicationNotes,
  updateStoredApplicationStatus,
} from "./store/applications.js";
import { kvBackendName } from "./store/kv.js";
import type { ApplicationReviewStatus } from "./types.js";

const VALID_STATUSES: ApplicationReviewStatus[] = [
  "new",
  "reviewing",
  "interview",
  "rejected",
  "hired",
];

export function createApp() {
  const allowedHosts = process.env.ALLOWED_HOSTS?.split(",")
    .map((h) => h.trim())
    .filter(Boolean);

  // Bind as a public MCP host (not localhost-only) so remote clients are not
  // rejected by the package's default DNS-rebinding Host/Origin guards.
  // Set ALLOWED_HOSTS=careers.example.com,localhost for production hardening.
  const app = createMcpHonoApp({
    host: "0.0.0.0",
    allowedHosts: allowedHosts?.length ? allowedHosts : undefined,
    maxRequestBodySize: 256 * 1024,
  });

  app.get("/", (c) => {
    const html = renderLandingPage(new URL(c.req.url));
    return c.html(html);
  });

  app.get("/health", (c) =>
    c.json({ ok: true, service: "hire-mcp", kv: kvBackendName() }),
  );

  app.get("/admin/applications", async (c) => c.html(await renderApplicationsAdmin()));

  app.get("/admin/applications.json", async (c) => c.json(await getAdminApplicationsPayload()));

  app.post("/admin/applications/status.json", async (c) => {
    const form = await c.req.formData();
    const receiptId = String(form.get("receipt_id") ?? "").trim();
    const status = String(form.get("status") ?? "").trim() as ApplicationReviewStatus;

    if (!receiptId || !VALID_STATUSES.includes(status)) {
      return c.json({ ok: false, error: "Invalid status update request" }, 400);
    }

    const updated = await updateStoredApplicationStatus(receiptId, status);
    if (!updated.ok) {
      return c.json({ ok: false, error: updated.error }, 400);
    }

    return c.json({ ok: true });
  });

  app.post("/admin/applications/notes.json", async (c) => {
    const form = await c.req.formData();
    const receiptId = String(form.get("receipt_id") ?? "").trim();
    const notes = String(form.get("notes") ?? "");

    if (!receiptId) {
      return c.json({ ok: false, error: "Missing receipt_id" }, 400);
    }
    if (notes.length > 5000) {
      return c.json({ ok: false, error: "Notes too long (max 5000)" }, 400);
    }

    const updated = await updateStoredApplicationNotes(receiptId, notes);
    if (!updated.ok) {
      return c.json({ ok: false, error: updated.error }, 400);
    }

    return c.json({ ok: true });
  });

  app.post("/admin/applications/status", async (c) => {
    const form = await c.req.formData();
    const receiptId = String(form.get("receipt_id") ?? "").trim();
    const status = String(form.get("status") ?? "").trim() as ApplicationReviewStatus;

    if (!receiptId || !VALID_STATUSES.includes(status)) {
      return c.text("Invalid status update request", 400);
    }

    const updated = await updateStoredApplicationStatus(receiptId, status);
    if (!updated.ok) {
      return c.text(updated.error, 400);
    }

    return c.redirect("/admin/applications");
  });

  app.all("/mcp", async (c) => {
    const ip = clientIpFromHeaders(c.req.raw.headers);
    const limit = checkRateLimit(`mcp:${ip}`, {
      windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000),
      max: Number(process.env.RATE_LIMIT_MAX ?? 60),
    });
    if (!limit.ok) {
      return c.json(
        { error: "Rate limit exceeded", retry_after_sec: limit.retryAfterSec },
        429,
      );
    }

    const server = createHireMcpServer();
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    return transport.handleRequest(c.req.raw, {
      parsedBody: (c as { get: (key: "parsedBody") => unknown }).get("parsedBody"),
    });
  });

  return app;
}
