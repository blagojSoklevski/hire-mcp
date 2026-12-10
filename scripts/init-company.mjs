#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const companyPath = path.join(root, "config/company.json");

function arg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

async function prompt(rl, label, fallback) {
  const answer = await rl.question(`${label}${fallback ? ` [${fallback}]` : ""}: `);
  return answer.trim() || fallback || "";
}

const company = JSON.parse(readFileSync(companyPath, "utf8"));

let name = arg("name");
let email = arg("email");
let privacy = arg("privacy");
let careers = arg("careers");
let tagline = arg("tagline");
let accent = arg("accent");
let logo = arg("logo");

const interactive = ![name, email, privacy, careers].every(Boolean);
if (interactive) {
  const rl = createInterface({ input, output });
  name = await prompt(rl, "Company name", name || company.name);
  tagline = await prompt(rl, "Tagline", tagline || company.tagline);
  email = await prompt(rl, "Hiring email", email || company.hiringEmail);
  privacy = await prompt(rl, "Privacy policy URL", privacy || company.privacyPolicyUrl);
  careers = await prompt(rl, "Careers URL", careers || company.careersUrl);
  accent = await prompt(rl, "Accent color (optional)", accent || company.accentColor || "#0f5c4c");
  logo = await prompt(rl, "Logo URL (optional)", logo || company.logoUrl || "");
  rl.close();
}

const next = {
  ...company,
  name: name || company.name,
  tagline: tagline || company.tagline,
  hiringEmail: email || company.hiringEmail,
  privacyPolicyUrl: privacy || company.privacyPolicyUrl,
  careersUrl: careers || company.careersUrl,
  accentColor: accent || company.accentColor || "#0f5c4c",
  applyBlurb:
    company.applyBlurb ||
    "Apply through your own AI assistant via MCP — or email us if you prefer.",
};
if (logo) next.logoUrl = logo;
else if (company.logoUrl) next.logoUrl = company.logoUrl;

writeFileSync(companyPath, `${JSON.stringify(next, null, 2)}\n`);
console.log(`[init:company] wrote ${companyPath}`);
console.log("Next steps:");
console.log("  1. cp examples/questions/*.json private/questions/");
console.log("  2. Edit jobs/ and config/culture/");
console.log("  3. Set ADMIN_TOKEN (or DEMO_MODE=1) and MCP_PUBLIC_URL in .env");
console.log("  4. npm run doctor -- --strict");
