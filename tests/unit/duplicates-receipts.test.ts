import { beforeEach, describe, expect, it } from "vitest";
import {
  findRecentDuplicate,
  rememberSubmission,
  tryClaimSubmission,
} from "../../src/middleware/duplicates.js";
import { __resetKvForTests } from "../../src/store/kv.js";
import { findReceipt, saveReceipt } from "../../src/store/receipts.js";

describe("duplicates and receipts", () => {
  beforeEach(async () => {
    await __resetKvForTests();
  });

  it("normalizes duplicate keys by lowercasing email", async () => {
    await rememberSubmission("Jane@Example.com", "senior-fullstack", "app_1", 60_000);
    await expect(
      findRecentDuplicate(" jane@example.com ", "senior-fullstack"),
    ).resolves.toEqual({ receiptId: "app_1" });
    await expect(
      findRecentDuplicate("jane@example.com", "other-role"),
    ).resolves.toBeUndefined();
  });

  it("claims a cooldown slot atomically with setNx", async () => {
    await expect(
      tryClaimSubmission("a@example.com", "role", "app_a", 60_000),
    ).resolves.toEqual({ ok: true });
    await expect(
      tryClaimSubmission("a@example.com", "role", "app_b", 60_000),
    ).resolves.toEqual({ ok: false, existingReceiptId: "app_a" });
  });

  it("matches receipts case-insensitively on email", async () => {
    await saveReceipt({
      receipt_id: "app_9",
      role_id: "senior-fullstack",
      email: "Jane@Example.com",
      submitted_at: "2026-01-01T00:00:00.000Z",
      next_steps: "Thanks",
    });

    await expect(findReceipt("app_9", "jane@example.com")).resolves.toMatchObject({
      receipt_id: "app_9",
    });
    await expect(findReceipt("app_9", "other@example.com")).resolves.toBeUndefined();
    await expect(findReceipt("missing", "jane@example.com")).resolves.toBeUndefined();
  });
});
