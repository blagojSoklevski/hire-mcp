import path from "node:path";
import { fileURLToPath } from "node:url";

/** Prefer staged assets next to this function (always deployed with /api). */
const vendorRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "vendor");
process.env.HIRE_MCP_ROOT = process.env.HIRE_MCP_ROOT?.trim() || vendorRoot;
