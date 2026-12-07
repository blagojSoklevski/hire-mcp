import { existsSync, readFileSync } from "node:fs";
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

/** Assets shipped beside this module for serverless bundlers (Vercel NFT). */
const BUNDLED_FILES = [
  "./bundled/config/company.json",
  "./bundled/config/culture/about.md",
  "./bundled/config/culture/benefits.md",
  "./bundled/config/culture/hiring-process.md",
  "./bundled/config/culture/tech-stack.md",
  "./bundled/jobs/product-designer.md",
  "./bundled/jobs/senior-fullstack.md",
  "./bundled/private/questions/product-designer.json",
  "./bundled/private/questions/senior-fullstack.json",
] as const;

for (const rel of BUNDLED_FILES) {
  // Static URL + readFileSync so file tracers keep these in the function bundle.
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
}

function resolveRoot(): string {
  const bundled = path.join(here, "bundled");
  if (hasCompanyConfig(bundled)) return bundled;

  const fromEnv = process.env.HIRE_MCP_ROOT?.trim();
  if (fromEnv && hasCompanyConfig(fromEnv)) return fromEnv;

  const candidates = [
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

  throw new Error(
    "Could not locate hire-mcp root (missing config/company.json). " +
      `Looked beside ${here} and HIRE_MCP_ROOT.`,
  );
}

/** Repo root containing config/ and jobs/. */
export const ROOT_DIR = resolveRoot();

export const CONFIG_DIR = path.join(ROOT_DIR, "config");
export const CULTURE_DIR = path.join(CONFIG_DIR, "culture");
export const JOBS_DIR = path.join(ROOT_DIR, "jobs");
export const PRIVATE_QUESTIONS_DIR = path.join(ROOT_DIR, "private", "questions");
export const COMPANY_CONFIG_PATH = path.join(CONFIG_DIR, "company.json");
