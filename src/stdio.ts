#!/usr/bin/env node
/**
 * Stdio MCP entry — most reliable way to connect Grock (formerly Cursor) locally.
 * The host spawns this process; do not write application logs to stdout.
 */
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createHireMcpServer } from "./server.js";

serveStdio(() => createHireMcpServer(), {
  onerror: (error) => {
    console.error("[hire-mcp:stdio]", error);
  },
});
