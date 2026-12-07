import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import { ROOT_DIR } from "../paths.js";
import type { ApplicationReviewStatus, StoredApplication } from "../types.js";

const DEFAULT_RELATIVE = path.join("data", "applications.jsonl");
const VALID_STATUSES: ApplicationReviewStatus[] = [
  "new",
  "reviewing",
  "interview",
  "rejected",
  "hired",
];

export function applicationsStorePath(): string {
  const configured = process.env.APPLICATIONS_LOG_PATH?.trim();
  return configured
    ? path.isAbsolute(configured)
      ? configured
      : path.join(ROOT_DIR, configured)
    : path.join(ROOT_DIR, DEFAULT_RELATIVE);
}

export function ensureApplicationsStore(): string {
  const filePath = applicationsStorePath();
  mkdirSync(path.dirname(filePath), { recursive: true });
  if (!existsSync(filePath)) {
    writeFileSync(filePath, "", "utf8");
  }
  return filePath;
}

function normalizeStatus(value: unknown): ApplicationReviewStatus {
  return VALID_STATUSES.includes(value as ApplicationReviewStatus)
    ? (value as ApplicationReviewStatus)
    : "new";
}

function normalizeRecord(
  record: Omit<StoredApplication, "status" | "status_updated_at" | "notes"> &
    Partial<Pick<StoredApplication, "status" | "status_updated_at" | "notes">>,
): StoredApplication {
  const status = normalizeStatus(record.status);
  const updatedAt =
    record.status_updated_at && typeof record.status_updated_at === "string"
      ? record.status_updated_at
      : record.submitted_at;
  return {
    ...record,
    cv_markdown: typeof record.cv_markdown === "string" ? record.cv_markdown : "",
    notes: typeof record.notes === "string" ? record.notes : "",
    status,
    status_updated_at: updatedAt,
  } as StoredApplication;
}

function rewriteAll(apps: StoredApplication[]): void {
  const filePath = ensureApplicationsStore();
  const body = apps
    .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))
    .map((app) => JSON.stringify(app))
    .join("\n");
  writeFileSync(filePath, body ? `${body}\n` : "", "utf8");
}

export function appendStoredApplication(
  record: Omit<StoredApplication, "status" | "status_updated_at"> &
    Partial<Pick<StoredApplication, "status" | "status_updated_at">>,
): string {
  const filePath = ensureApplicationsStore();
  const normalized = normalizeRecord(record);
  appendFileSync(filePath, `${JSON.stringify(normalized)}\n`, "utf8");
  return filePath;
}

export function listStoredApplications(): StoredApplication[] {
  const filePath = applicationsStorePath();
  if (!existsSync(filePath)) return [];
  const raw = readFileSync(filePath, "utf8");
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => normalizeRecord(JSON.parse(line) as StoredApplication))
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
}

export function updateStoredApplicationStatus(
  receiptId: string,
  status: ApplicationReviewStatus,
): { ok: true } | { ok: false; error: string } {
  const normalizedStatus = normalizeStatus(status);
  if (normalizedStatus !== status) {
    return { ok: false, error: `Invalid status: ${status}` };
  }

  const all = listStoredApplications();
  let found = false;
  const updated = all.map((app) => {
    if (app.receipt_id !== receiptId) return app;
    found = true;
    return {
      ...app,
      status,
      status_updated_at: new Date().toISOString(),
    } satisfies StoredApplication;
  });

  if (!found) {
    return { ok: false, error: `Unknown receipt_id: ${receiptId}` };
  }

  rewriteAll(updated);
  return { ok: true };
}

export function updateStoredApplicationNotes(
  receiptId: string,
  notes: string,
): { ok: true } | { ok: false; error: string } {
  const all = listStoredApplications();
  let found = false;
  const updated = all.map((app) => {
    if (app.receipt_id !== receiptId) return app;
    found = true;
    return {
      ...app,
      notes,
    } satisfies StoredApplication;
  });

  if (!found) {
    return { ok: false, error: `Unknown receipt_id: ${receiptId}` };
  }

  rewriteAll(updated);
  return { ok: true };
}

export function applicationStatuses(): ApplicationReviewStatus[] {
  return [...VALID_STATUSES];
}
