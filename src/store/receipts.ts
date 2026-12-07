import type { SubmissionReceipt } from "../types.js";
import { getKvStore } from "./kv.js";

const KEY_PREFIX = "hire:receipt:";
const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

function receiptKey(receiptId: string): string {
  return `${KEY_PREFIX}${receiptId}`;
}

function receiptTtlSeconds(): number {
  const ms = Number(process.env.RECEIPT_TTL_MS ?? DEFAULT_TTL_SECONDS * 1000);
  return Math.max(60, Math.ceil(ms / 1000));
}

export async function saveReceipt(receipt: SubmissionReceipt): Promise<void> {
  await getKvStore().setJson(receiptKey(receipt.receipt_id), receipt, receiptTtlSeconds());
}

export async function getReceipt(receiptId: string): Promise<SubmissionReceipt | undefined> {
  const receipt = await getKvStore().getJson<SubmissionReceipt>(receiptKey(receiptId));
  return receipt ?? undefined;
}

export async function findReceipt(
  receiptId: string,
  email: string,
): Promise<SubmissionReceipt | undefined> {
  const receipt = await getReceipt(receiptId);
  if (!receipt) return undefined;
  if (receipt.email.toLowerCase() !== email.trim().toLowerCase()) return undefined;
  return receipt;
}
