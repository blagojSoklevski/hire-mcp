#!/usr/bin/env node
import { serve } from "@hono/node-server";
// Vercel's Hono builder requires a direct `hono` import to detect the entrypoint.
import { Hono } from "hono";
import { createApp } from "./app.js";
import { loadCompanyConfig } from "./loaders/company.js";
import { loadJobs } from "./loaders/jobs.js";
import { kvBackendName } from "./store/kv.js";

const app = createApp() as Hono;

const onVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

async function maybePurgeExpired() {
  if (!/^(1|true|yes)$/i.test(process.env.RETENTION_PURGE ?? "")) return;
  try {
    const { purgeExpiredApplications } = await import("./store/applications.js");
    const result = await purgeExpiredApplications();
    console.log(`[hire-mcp] retention purge: removed ${result.purged} application(s)`);
  } catch (err) {
    console.error("[hire-mcp] retention purge failed", err);
  }
}

// Vercel/Hono serverless imports this module and uses the default export.
// Only bind a local port when running as a long-lived Node process.
if (!onVercel) {
  const port = Number(process.env.PORT ?? 8787);
  const company = loadCompanyConfig();
  const roles = loadJobs().filter((r) => r.status === "open");

  void maybePurgeExpired();

  serve({ fetch: app.fetch, port }, (info) => {
    console.log(
      `[hire-mcp] ${company.name} listening on http://localhost:${info.port} (${roles.length} open roles)`,
    );
    console.log(`[hire-mcp] MCP endpoint: http://localhost:${info.port}/mcp`);
    console.log(`[hire-mcp] KV backend: ${kvBackendName()}`);
  });
}

export default app;
