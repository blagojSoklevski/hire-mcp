#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const strict = process.argv.includes("--strict") || process.env.STRICT === "1";

const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}
function warn(msg) {
  warnings.push(msg);
}

const companyPath = path.join(root, "config/company.json");
if (!existsSync(companyPath)) {
  fail("Missing config/company.json");
} else {
  const company = JSON.parse(readFileSync(companyPath, "utf8"));
  if (!company.name?.trim()) fail("company.name is empty");
  if (company.name === "Northbeam Studio") {
    warn('company.name is still the demo default "Northbeam Studio"');
  }
  for (const field of ["privacyPolicyUrl", "careersUrl", "hiringEmail"]) {
    const value = String(company[field] ?? "");
    if (!value) fail(`company.${field} is empty`);
    else if (/example\.com|localhost|127\.0\.0\.1/i.test(value)) {
      (strict ? fail : warn)(`company.${field} looks like a placeholder (${value})`);
    }
  }
  if (!Number.isFinite(company.retentionDays) || company.retentionDays <= 0) {
    fail("company.retentionDays must be a positive number");
  }
}

const mcpUrl = process.env.MCP_PUBLIC_URL?.trim();
if (!mcpUrl) {
  warn("MCP_PUBLIC_URL is unset — landing page may show a localhost MCP URL");
} else if (/localhost|127\.0\.0\.1/i.test(mcpUrl) && strict) {
  fail(`MCP_PUBLIC_URL still points at localhost (${mcpUrl})`);
}

const demo = /^(1|true|yes)$/i.test(process.env.DEMO_MODE ?? "");
const admin = Boolean(process.env.ADMIN_TOKEN?.trim());
if (!demo && !admin) {
  (strict || process.env.NODE_ENV === "production" ? fail : warn)(
    "Set ADMIN_TOKEN (production) or DEMO_MODE=1 (public demo inbox)",
  );
}

if (process.env.VERCEL || process.env.VERCEL_ENV) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    fail("Vercel deploy detected without UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN");
  }
}

const jobsDir = path.join(root, "jobs");
const jobFiles = existsSync(jobsDir)
  ? readdirSync(jobsDir).filter((f) => f.endsWith(".md") || f.endsWith(".json"))
  : [];
if (jobFiles.length === 0) fail("No job files found under jobs/");

let openCount = 0;
for (const file of jobFiles) {
  const raw = readFileSync(path.join(jobsDir, file), "utf8");
  let id;
  let status = "open";
  if (file.endsWith(".json")) {
    const data = JSON.parse(raw);
    id = data.id;
    status = data.status ?? "open";
  } else {
    const parsed = matter(raw);
    id = parsed.data?.id;
    status = parsed.data?.status ?? "open";
  }
  if (!id) {
    fail(`Job file ${file} is missing an id`);
    continue;
  }
  if (status === "closed") continue;
  openCount += 1;
  const privateQ = path.join(root, "private/questions", `${id}.json`);
  const exampleQ = path.join(root, "examples/questions", `${id}.json`);
  if (!existsSync(privateQ) && !existsSync(exampleQ)) {
    fail(`Open role "${id}" has no questions file in private/questions or examples/questions`);
  } else if (!existsSync(privateQ) && existsSync(exampleQ)) {
    warn(`Role "${id}" is using examples/questions — copy to private/questions for real hiring`);
  }
}

if (openCount === 0) warn("No open roles found");

for (const w of warnings) console.warn(`[doctor:warn] ${w}`);
for (const e of errors) console.error(`[doctor:error] ${e}`);

if (errors.length) {
  console.error(`[doctor] ${errors.length} error(s), ${warnings.length} warning(s)`);
  process.exit(1);
}
console.log(`[doctor] ok (${warnings.length} warning(s))`);
