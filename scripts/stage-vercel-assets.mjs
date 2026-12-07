import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const vendor = path.join(root, "api", "vendor");

rmSync(vendor, { recursive: true, force: true });
mkdirSync(vendor, { recursive: true });

for (const dir of ["config", "jobs", "private"]) {
  cpSync(path.join(root, dir), path.join(vendor, dir), { recursive: true });
}

console.log(`[stage-vercel-assets] copied config/jobs/private -> ${vendor}`);
