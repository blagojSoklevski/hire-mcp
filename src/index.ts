#!/usr/bin/env node
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadCompanyConfig } from "./loaders/company.js";
import { loadJobs } from "./loaders/jobs.js";
import { kvBackendName } from "./store/kv.js";

const app = createApp();

// Vercel/Hono serverless imports this module and uses the default export.
// Only bind a local port when running as a long-lived Node process.
if (!process.env.VERCEL) {
  const port = Number(process.env.PORT ?? 8787);
  const company = loadCompanyConfig();
  const roles = loadJobs().filter((r) => r.status === "open");

  serve({ fetch: app.fetch, port }, (info) => {
    console.log(
      `[hire-mcp] ${company.name} listening on http://localhost:${info.port} (${roles.length} open roles)`,
    );
    console.log(`[hire-mcp] MCP endpoint: http://localhost:${info.port}/mcp`);
    console.log(`[hire-mcp] KV backend: ${kvBackendName()}`);
  });
}

export default app;
