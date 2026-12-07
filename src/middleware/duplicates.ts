import { getKvStore } from "../store/kv.js";

interface DuplicateEntry {
  receiptId: string;
}

function keyFor(email: string, roleId: string): string {
  return `hire:dup:${email.trim().toLowerCase()}::${roleId}`;
}

export async function findRecentDuplicate(
  email: string,
  roleId: string,
): Promise<{ receiptId: string } | undefined> {
  const entry = await getKvStore().getJson<DuplicateEntry>(keyFor(email, roleId));
  if (!entry?.receiptId) return undefined;
  return { receiptId: entry.receiptId };
}

export async function rememberSubmission(
  email: string,
  roleId: string,
  receiptId: string,
  cooldownMs = 24 * 60 * 60 * 1000,
): Promise<void> {
  const ttlSeconds = Math.max(60, Math.ceil(cooldownMs / 1000));
  await getKvStore().setJson(keyFor(email, roleId), { receiptId } satisfies DuplicateEntry, ttlSeconds);
}
