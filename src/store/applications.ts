import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  renameSync,
} from "node:fs";
import path from "node:path";
import { ROOT_DIR } from "../paths.js";
import type { ApplicationReviewStatus, StoredApplication } from "../types.js";
import { getKvStore, kvBackendName } from "./kv.js";

const DEFAULT_RELATIVE = path.join("data", "applications.jsonl");
/** Legacy single-blob key — migrated on read when present. */
const KV_LEGACY_LIST_KEY = "hire:applications";
const KV_INDEX_KEY = "hire:app-index";
const KV_APP_PREFIX = "hire:app:";

const VALID_STATUSES: ApplicationReviewStatus[] = [
  "new",
  "reviewing",
  "interview",
  "rejected",
  "hired",
  "archived",
];

let fileWriteChain: Promise<void> = Promise.resolve();

function withFileLock<T>(fn: () => T): Promise<T> {
  const run = fileWriteChain.then(() => fn());
  fileWriteChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function applicationsStorePath(): string {
  const configured = process.env.APPLICATIONS_LOG_PATH?.trim();
  return configured
    ? path.isAbsolute(configured)
      ? configured
      : path.join(ROOT_DIR, configured)
    : path.join(ROOT_DIR, DEFAULT_RELATIVE);
}

/** Human-readable store location for admin UI / sink details. */
export function applicationsStoreLabel(): string {
  return usesKvStore() ? `upstash:${KV_INDEX_KEY}` : applicationsStorePath();
}

export function ensureApplicationsStore(): string {
  const filePath = applicationsStorePath();
  mkdirSync(path.dirname(filePath), { recursive: true });
  if (!existsSync(filePath)) {
    writeFileSync(filePath, "", "utf8");
  }
  return filePath;
}

function usesKvStore(): boolean {
  return kvBackendName() === "upstash";
}

function appKey(receiptId: string): string {
  return `${KV_APP_PREFIX}${receiptId}`;
}

function normalizeStatus(value: unknown): ApplicationReviewStatus {
  return VALID_STATUSES.includes(value as ApplicationReviewStatus)
    ? (value as ApplicationReviewStatus)
    : "new";
}

function normalizeRecord(
  record: Omit<StoredApplication, "status" | "status_updated_at" | "notes"> &
    Partial<
      Pick<
        StoredApplication,
        | "status"
        | "status_updated_at"
        | "notes"
        | "consented_at"
        | "privacy_policy_url"
        | "retention_days"
      >
    >,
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
    consented_at: typeof record.consented_at === "string" ? record.consented_at : "",
    privacy_policy_url:
      typeof record.privacy_policy_url === "string" ? record.privacy_policy_url : "",
    retention_days:
      typeof record.retention_days === "number" && Number.isFinite(record.retention_days)
        ? record.retention_days
        : 0,
    status,
    status_updated_at: updatedAt,
  } as StoredApplication;
}

function sortNewestFirst(apps: StoredApplication[]): StoredApplication[] {
  return [...apps].sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
}

async function migrateLegacyKvBlob(): Promise<void> {
  const kv = getKvStore();
  const legacy = await kv.getJson<StoredApplication[]>(KV_LEGACY_LIST_KEY);
  if (!Array.isArray(legacy) || legacy.length === 0) return;

  const existing = await kv.listRange(KV_INDEX_KEY, 0, -1);
  if (existing.length > 0) {
    await kv.del(KV_LEGACY_LIST_KEY);
    return;
  }

  for (const row of legacy) {
    const normalized = normalizeRecord(row);
    await kv.setJson(appKey(normalized.receipt_id), normalized);
    await kv.listPush(KV_INDEX_KEY, normalized.receipt_id);
  }
  await kv.del(KV_LEGACY_LIST_KEY);
}

async function readKvAll(): Promise<StoredApplication[]> {
  await migrateLegacyKvBlob();
  const kv = getKvStore();
  const ids = await kv.listRange(KV_INDEX_KEY, 0, -1);
  const apps: StoredApplication[] = [];
  const seen = new Set<string>();

  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const row = await kv.getJson<StoredApplication>(appKey(id));
    if (row) apps.push(normalizeRecord(row));
  }

  return sortNewestFirst(apps);
}

function readFileAll(): StoredApplication[] {
  const filePath = applicationsStorePath();
  if (!existsSync(filePath)) return [];
  const raw = readFileSync(filePath, "utf8");
  const apps: StoredApplication[] = [];

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      apps.push(normalizeRecord(JSON.parse(trimmed) as StoredApplication));
    } catch {
      console.error("[hire-mcp] Skipping corrupt applications.jsonl line");
    }
  }

  return sortNewestFirst(apps);
}

function rewriteFileAll(apps: StoredApplication[]): void {
  const filePath = ensureApplicationsStore();
  const body = [...apps]
    .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))
    .map((app) => JSON.stringify(app))
    .join("\n");
  const tmp = `${filePath}.tmp`;
  writeFileSync(tmp, body ? `${body}\n` : "", "utf8");
  renameSync(tmp, filePath);
}

export async function appendStoredApplication(
  record: Omit<StoredApplication, "status" | "status_updated_at"> &
    Partial<Pick<StoredApplication, "status" | "status_updated_at">>,
): Promise<string> {
  const normalized = normalizeRecord(record);

  if (usesKvStore()) {
    const kv = getKvStore();
    await kv.setJson(appKey(normalized.receipt_id), normalized);
    await kv.listPush(KV_INDEX_KEY, normalized.receipt_id);
    return applicationsStoreLabel();
  }

  return withFileLock(() => {
    const filePath = ensureApplicationsStore();
    appendFileSync(filePath, `${JSON.stringify(normalized)}\n`, "utf8");
    return filePath;
  });
}

export async function getStoredApplication(
  receiptId: string,
): Promise<StoredApplication | undefined> {
  if (usesKvStore()) {
    const row = await getKvStore().getJson<StoredApplication>(appKey(receiptId));
    return row ? normalizeRecord(row) : undefined;
  }
  return (await listStoredApplications()).find((a) => a.receipt_id === receiptId);
}

export async function listStoredApplications(): Promise<StoredApplication[]> {
  if (usesKvStore()) return readKvAll();
  return withFileLock(() => readFileAll());
}

export async function updateStoredApplicationStatus(
  receiptId: string,
  status: ApplicationReviewStatus,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const normalizedStatus = normalizeStatus(status);
  if (normalizedStatus !== status) {
    return { ok: false, error: `Invalid status: ${status}` };
  }

  if (usesKvStore()) {
    const kv = getKvStore();
    const current = await kv.getJson<StoredApplication>(appKey(receiptId));
    if (!current) return { ok: false, error: `Unknown receipt_id: ${receiptId}` };
    const updated = normalizeRecord({
      ...current,
      status,
      status_updated_at: new Date().toISOString(),
    });
    await kv.setJson(appKey(receiptId), updated);
    return { ok: true };
  }

  return withFileLock(() => {
    const all = readFileAll();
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
    if (!found) return { ok: false as const, error: `Unknown receipt_id: ${receiptId}` };
    rewriteFileAll(updated);
    return { ok: true as const };
  });
}

export async function updateStoredApplicationNotes(
  receiptId: string,
  notes: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (usesKvStore()) {
    const kv = getKvStore();
    const current = await kv.getJson<StoredApplication>(appKey(receiptId));
    if (!current) return { ok: false, error: `Unknown receipt_id: ${receiptId}` };
    const updated = normalizeRecord({ ...current, notes });
    await kv.setJson(appKey(receiptId), updated);
    return { ok: true };
  }

  return withFileLock(() => {
    const all = readFileAll();
    let found = false;
    const updated = all.map((app) => {
      if (app.receipt_id !== receiptId) return app;
      found = true;
      return { ...app, notes } satisfies StoredApplication;
    });
    if (!found) return { ok: false as const, error: `Unknown receipt_id: ${receiptId}` };
    rewriteFileAll(updated);
    return { ok: true as const };
  });
}

export async function deleteStoredApplication(
  receiptId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (usesKvStore()) {
    const kv = getKvStore();
    const current = await kv.getJson<StoredApplication>(appKey(receiptId));
    if (!current) return { ok: false, error: `Unknown receipt_id: ${receiptId}` };
    await kv.del(appKey(receiptId));
    // Soft-remove from index by rewriting without this id (list has no LREM in our thin API).
    const ids = await kv.listRange(KV_INDEX_KEY, 0, -1);
    await kv.del(KV_INDEX_KEY);
    for (const id of ids) {
      if (id && id !== receiptId) await kv.listPush(KV_INDEX_KEY, id);
    }
    return { ok: true };
  }

  return withFileLock(() => {
    const all = readFileAll();
    const next = all.filter((a) => a.receipt_id !== receiptId);
    if (next.length === all.length) {
      return { ok: false as const, error: `Unknown receipt_id: ${receiptId}` };
    }
    rewriteFileAll(next);
    return { ok: true as const };
  });
}

export async function purgeExpiredApplications(
  now = Date.now(),
): Promise<{ purged: number }> {
  const all = await listStoredApplications();
  let purged = 0;
  for (const app of all) {
    const days =
      app.retention_days > 0
        ? app.retention_days
        : Number(process.env.DEFAULT_RETENTION_DAYS ?? 180);
    const submitted = Date.parse(app.submitted_at);
    if (!Number.isFinite(submitted)) continue;
    const ageDays = (now - submitted) / (24 * 60 * 60 * 1000);
    if (ageDays > days) {
      const result = await deleteStoredApplication(app.receipt_id);
      if (result.ok) purged += 1;
    }
  }
  return { purged };
}

export function applicationStatuses(): ApplicationReviewStatus[] {
  return [...VALID_STATUSES];
}
