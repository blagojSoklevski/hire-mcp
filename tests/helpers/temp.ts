import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export function withTempApplicationsLog() {
  const dir = mkdtempSync(path.join(tmpdir(), "hire-mcp-int-"));
  const previous = process.env.APPLICATIONS_LOG_PATH;
  process.env.APPLICATIONS_LOG_PATH = path.join(dir, "applications.jsonl");

  return {
    dir,
    path: process.env.APPLICATIONS_LOG_PATH,
    restore() {
      if (previous === undefined) delete process.env.APPLICATIONS_LOG_PATH;
      else process.env.APPLICATIONS_LOG_PATH = previous;
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
