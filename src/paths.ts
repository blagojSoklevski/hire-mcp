import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function findRoot(start: string): string {
  let dir = start;
  for (;;) {
    if (existsSync(path.join(dir, "config", "company.json"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error("Could not locate hire-mcp root (missing config/company.json)");
    }
    dir = parent;
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));

/** Repo root containing config/ and jobs/. */
export const ROOT_DIR = (() => {
  try {
    return findRoot(here);
  } catch {
    // Vercel / bundled entry: walk from cwd as a fallback.
    return findRoot(process.cwd());
  }
})();

export const CONFIG_DIR = path.join(ROOT_DIR, "config");
export const CULTURE_DIR = path.join(CONFIG_DIR, "culture");
export const JOBS_DIR = path.join(ROOT_DIR, "jobs");
export const PRIVATE_QUESTIONS_DIR = path.join(ROOT_DIR, "private", "questions");
export const COMPANY_CONFIG_PATH = path.join(CONFIG_DIR, "company.json");
