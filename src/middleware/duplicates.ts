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

/** Atomically claim the (email, role) cooldown slot. */
export async function tryClaimSubmission(
  email: string,
  roleId: string,
  receiptId: string,
  cooldownMs = 24 * 60 * 60 * 1000,
): Promise<{ ok: true } | { ok: false; existingReceiptId: string }> {
  const ttlSeconds = Math.max(60, Math.ceil(cooldownMs / 1000));
  const key = keyFor(email, roleId);
  const written = await getKvStore().setNx(
    key,
    { receiptId } satisfies DuplicateEntry,
    ttlSeconds,
  );
  if (written) return { ok: true };
  const existing = await findRecentDuplicate(email, roleId);
  return {
    ok: false,
    existingReceiptId: existing?.receiptId ?? "unknown",
  };
}

export async function releaseSubmissionClaim(email: string, roleId: string): Promise<void> {
  await getKvStore().del(keyFor(email, roleId));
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
