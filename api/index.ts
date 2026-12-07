import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const vendorRoot = path.join(here, "vendor");
const projectRoot = path.join(here, "..");

if (existsSync(path.join(vendorRoot, "config", "company.json"))) {
  process.env.HIRE_MCP_ROOT = vendorRoot;
} else if (existsSync(path.join(projectRoot, "config", "company.json"))) {
  process.env.HIRE_MCP_ROOT = projectRoot;
} else if (existsSync(path.join("/var/task", "config", "company.json"))) {
  process.env.HIRE_MCP_ROOT = "/var/task";
} else if (existsSync(path.join("/var/task", "api", "vendor", "config", "company.json"))) {
  process.env.HIRE_MCP_ROOT = path.join("/var/task", "api", "vendor");
}

export default async function handler(request: Request): Promise<Response> {
  try {
    const { createApp } = await import("../src/app.js");
    return await createApp().fetch(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    console.error("hire-mcp handler failed:", {
      message,
      stack,
      here,
      vendorRoot,
      hireMcpRoot: process.env.HIRE_MCP_ROOT,
      vendorExists: existsSync(path.join(vendorRoot, "config", "company.json")),
      cwd: process.cwd(),
    });
    return new Response(
      JSON.stringify({
        ok: false,
        error: message,
        debug: {
          here,
          vendorRoot,
          hireMcpRoot: process.env.HIRE_MCP_ROOT ?? null,
          vendorExists: existsSync(path.join(vendorRoot, "config", "company.json")),
          cwd: process.cwd(),
        },
      }),
      { status: 500, headers: { "content-type": "application/json; charset=utf-8" } },
    );
  }
}
