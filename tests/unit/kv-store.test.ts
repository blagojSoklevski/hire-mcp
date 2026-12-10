import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetKvForTests, getKvStore } from "../../src/store/kv.js";

describe("memory kv store", () => {
  beforeEach(async () => {
    await __resetKvForTests();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(async () => {
    vi.useRealTimers();
    await __resetKvForTests();
  });

  it("round-trips JSON values", async () => {
    const kv = getKvStore();
    await kv.setJson("hire:demo", { hello: "world" });
    await expect(kv.getJson("hire:demo")).resolves.toEqual({ hello: "world" });
  });

  it("expires keys after ttl and supports delete/clearPrefix", async () => {
    const kv = getKvStore();
    await kv.setJson("hire:ttl", { n: 1 }, 5);
    await kv.setJson("hire:keep", { n: 2 });
    await kv.setJson("other:keep", { n: 3 });

    vi.advanceTimersByTime(5_001);
    await expect(kv.getJson("hire:ttl")).resolves.toBeNull();
    await expect(kv.getJson("hire:keep")).resolves.toEqual({ n: 2 });

    await kv.del("hire:keep");
    await expect(kv.getJson("hire:keep")).resolves.toBeNull();

    await kv.clearPrefix?.("hire:");
    await kv.setJson("hire:again", { n: 4 });
    await kv.clearPrefix?.("hire:");
    await expect(kv.getJson("hire:again")).resolves.toBeNull();
    await expect(kv.getJson("other:keep")).resolves.toEqual({ n: 3 });
  });

  it("supports setNx, listPush/listRange, and incr", async () => {
    const kv = getKvStore();
    await expect(kv.setNx("hire:nx", { a: 1 })).resolves.toBe(true);
    await expect(kv.setNx("hire:nx", { a: 2 })).resolves.toBe(false);
    await expect(kv.getJson("hire:nx")).resolves.toEqual({ a: 1 });

    await kv.listPush("hire:list", "one");
    await kv.listPush("hire:list", "two");
    await expect(kv.listRange("hire:list")).resolves.toEqual(["one", "two"]);

    await expect(kv.incr("hire:counter", 60)).resolves.toBe(1);
    await expect(kv.incr("hire:counter", 60)).resolves.toBe(2);
  });
});
