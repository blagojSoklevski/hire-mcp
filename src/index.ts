#!/usr/bin/env node
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadCompanyConfig } from "./loaders/company.js";
import { loadJobs } from "./loaders/jobs.js";
import { kvBackendName } from "./store/kv.js";

// Default 8787 so Grock/Cursor configs pointing at localhost:8787/mcp hit this server.
const port = Number(process.env.PORT ?? 8787);
const company = loadCompanyConfig();
const roles = loadJobs().filter((r) => r.status === "open");

const app = createApp();

serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `[hire-mcp] ${company.name} listening on http://localhost:${info.port} (${roles.length} open roles)`,
  );
  console.log(`[hire-mcp] MCP endpoint: http://localhost:${info.port}/mcp`);
  console.log(`[hire-mcp] KV backend: ${kvBackendName()}`);
});
