import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function hasCompanyConfig(dir: string): boolean {
  return existsSync(path.join(dir, "config", "company.json"));
}

function findRoot(start: string): string | null {
  let dir = start;
  for (;;) {
    if (hasCompanyConfig(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));

function resolveRoot(): string {
  const fromEnv = process.env.HIRE_MCP_ROOT?.trim();
  if (fromEnv && hasCompanyConfig(fromEnv)) return fromEnv;

  const candidates = [
    path.join(here, "bundled"),
    here,
    path.join(here, ".."),
    path.join(here, "vendor"),
    path.join(here, "..", "vendor"),
    process.cwd(),
    "/var/task",
    path.join("/var/task", "bundled"),
    path.join("/var/task", "api", "vendor"),
  ];

  for (const candidate of candidates) {
    if (hasCompanyConfig(candidate)) return candidate;
    const walked = findRoot(candidate);
    if (walked) return walked;
  }

  // Serverless fallback: loaders use src/embedded-content.ts when files are absent.
  return path.join(here, "bundled");
}

/** Root containing config/ and jobs/ (repo root locally; may be virtual on Vercel). */
export const ROOT_DIR = resolveRoot();

export const CONFIG_DIR = path.join(ROOT_DIR, "config");
export const CULTURE_DIR = path.join(CONFIG_DIR, "culture");
export const JOBS_DIR = path.join(ROOT_DIR, "jobs");
export const PRIVATE_QUESTIONS_DIR = existsSync(path.join(ROOT_DIR, "screening", "questions"))
  ? path.join(ROOT_DIR, "screening", "questions")
  : path.join(ROOT_DIR, "private", "questions");
export const COMPANY_CONFIG_PATH = path.join(CONFIG_DIR, "company.json");
