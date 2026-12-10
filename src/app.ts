import { createMcpHonoApp } from "@modelcontextprotocol/hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import {
  getAdminApplicationsPayload,
  renderApplicationsAdmin,
  renderApplicationsCsv,
} from "./admin.js";
import { renderLandingPage } from "./landing.js";
import {
  ADMIN_SECURITY_HEADERS,
  checkAdminAccess,
  isDemoMode,
} from "./middleware/admin-auth.js";
import { checkRateLimitAsync, clientIpFromHeaders } from "./middleware/rate-limit.js";
import { createHireMcpServer } from "./server.js";
import {
  deleteStoredApplication,
  updateStoredApplicationNotes,
  updateStoredApplicationStatus,
} from "./store/applications.js";
import { kvBackendName, pingKv } from "./store/kv.js";
import type { ApplicationReviewStatus } from "./types.js";

const VALID_STATUSES: ApplicationReviewStatus[] = [
  "new",
  "reviewing",
  "interview",
  "rejected",
  "hired",
  "archived",
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function requireAdmin(c: any, asJson: boolean): Response | null {
  const queryToken =
    c.req.query("admin_token") ??
    new URL(c.req.url, "http://localhost").searchParams.get("admin_token");
  const access = checkAdminAccess(c.req.raw.headers, queryToken);
  if (access.ok) return null;
  if (asJson) {
    return c.json(
      { ok: false, error: access.error },
      access.status,
      ADMIN_SECURITY_HEADERS,
    ) as Response;
  }
  if (access.status === 401) {
    const html = `<!doctype html><html><body style="font:14px/1.4 system-ui;padding:2rem">
      <h1>Admin login</h1>
      <p>Enter ADMIN_TOKEN to open the inbox.</p>
      <form method="get"><input name="admin_token" type="password" autofocus style="padding:8px;min-width:240px" />
      <button type="submit">Open inbox</button></form>
      <p style="color:#666">Or send <code>Authorization: Bearer …</code> / <code>X-Admin-Token</code>.</p>
    </body></html>`;
    return c.html(html, 401, ADMIN_SECURITY_HEADERS) as Response;
  }
  return c.text(access.error, access.status, ADMIN_SECURITY_HEADERS) as Response;
}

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

  app.get("/health", async (c) => {
    const kv = kvBackendName();
    const body: Record<string, unknown> = { ok: true, service: "hire-mcp", kv };
    if (kv === "upstash") {
      const ping = await pingKv();
      body.kv_ping = ping.ok ? "ok" : ping.error;
      if (!ping.ok) body.ok = false;
    }
    return c.json(body, body.ok ? 200 : 503);
  });

  app.get("/admin/applications", async (c) => {
    const denied = requireAdmin(c, false);
    if (denied) return denied;
    const html = await renderApplicationsAdmin({ demo: isDemoMode() });
    return c.html(html, 200, ADMIN_SECURITY_HEADERS);
  });

  app.get("/admin/applications.json", async (c) => {
    const denied = requireAdmin(c, true);
    if (denied) return denied;
    return c.json(await getAdminApplicationsPayload(), 200, ADMIN_SECURITY_HEADERS);
  });

  app.get("/admin/applications.csv", async (c) => {
    const denied = requireAdmin(c, false);
    if (denied) return denied;
    const csv = await renderApplicationsCsv();
    return c.body(csv, 200, {
      ...ADMIN_SECURITY_HEADERS,
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="applications.csv"',
    });
  });

  app.post("/admin/applications/status.json", async (c) => {
    const denied = requireAdmin(c, true);
    if (denied) return denied;
    const form = await c.req.formData();
    const receiptId = String(form.get("receipt_id") ?? "").trim();
    const status = String(form.get("status") ?? "").trim() as ApplicationReviewStatus;

    if (!receiptId || !VALID_STATUSES.includes(status)) {
      return c.json(
        { ok: false, error: "Invalid status update request" },
        400,
        ADMIN_SECURITY_HEADERS,
      );
    }

    const updated = await updateStoredApplicationStatus(receiptId, status);
    if (!updated.ok) {
      return c.json({ ok: false, error: updated.error }, 400, ADMIN_SECURITY_HEADERS);
    }

    return c.json({ ok: true }, 200, ADMIN_SECURITY_HEADERS);
  });

  app.post("/admin/applications/notes.json", async (c) => {
    const denied = requireAdmin(c, true);
    if (denied) return denied;
    const form = await c.req.formData();
    const receiptId = String(form.get("receipt_id") ?? "").trim();
    const notes = String(form.get("notes") ?? "");

    if (!receiptId) {
      return c.json({ ok: false, error: "Missing receipt_id" }, 400, ADMIN_SECURITY_HEADERS);
    }
    if (notes.length > 5000) {
      return c.json(
        { ok: false, error: "Notes too long (max 5000)" },
        400,
        ADMIN_SECURITY_HEADERS,
      );
    }

    const updated = await updateStoredApplicationNotes(receiptId, notes);
    if (!updated.ok) {
      return c.json({ ok: false, error: updated.error }, 400, ADMIN_SECURITY_HEADERS);
    }

    return c.json({ ok: true }, 200, ADMIN_SECURITY_HEADERS);
  });

  app.post("/admin/applications/delete.json", async (c) => {
    const denied = requireAdmin(c, true);
    if (denied) return denied;
    const form = await c.req.formData();
    const receiptId = String(form.get("receipt_id") ?? "").trim();
    if (!receiptId) {
      return c.json({ ok: false, error: "Missing receipt_id" }, 400, ADMIN_SECURITY_HEADERS);
    }
    const deleted = await deleteStoredApplication(receiptId);
    if (!deleted.ok) {
      return c.json({ ok: false, error: deleted.error }, 400, ADMIN_SECURITY_HEADERS);
    }
    return c.json({ ok: true }, 200, ADMIN_SECURITY_HEADERS);
  });

  app.post("/admin/applications/status", async (c) => {
    const denied = requireAdmin(c, false);
    if (denied) return denied;
    const form = await c.req.formData();
    const receiptId = String(form.get("receipt_id") ?? "").trim();
    const status = String(form.get("status") ?? "").trim() as ApplicationReviewStatus;

    if (!receiptId || !VALID_STATUSES.includes(status)) {
      return c.text("Invalid status update request", 400, ADMIN_SECURITY_HEADERS);
    }

    const updated = await updateStoredApplicationStatus(receiptId, status);
    if (!updated.ok) {
      return c.text(updated.error, 400, ADMIN_SECURITY_HEADERS);
    }

    return c.redirect("/admin/applications", 302);
  });

  app.all("/mcp", async (c) => {
    if (c.req.method === "GET" || c.req.method === "DELETE") {
      return c.json(
        { error: "Method not allowed. Use POST for Streamable HTTP MCP." },
        405,
      );
    }

    const ip = clientIpFromHeaders(c.req.raw.headers);
    const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000);
    const max = Number(process.env.RATE_LIMIT_MAX ?? 60);
    const limit = await checkRateLimitAsync(`mcp:${ip}`, { windowMs, max });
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
