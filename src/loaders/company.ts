import { readFileSync } from "node:fs";
import { embeddedCompany } from "../embedded-content.js";
import { COMPANY_CONFIG_PATH } from "../paths.js";
import type { CompanyConfig } from "../types.js";

let cached: CompanyConfig | null = null;

export function loadCompanyConfig(force = false): CompanyConfig {
  if (cached && !force) return cached;
  try {
    const raw = readFileSync(COMPANY_CONFIG_PATH, "utf8");
    cached = JSON.parse(raw) as CompanyConfig;
  } catch {
    cached = {
      ...embeddedCompany,
      departments: [...embeddedCompany.departments],
    } as CompanyConfig;
  }
  return cached;
}
