import { Redis } from "@upstash/redis";

export interface KvStore {
  getJson<T>(key: string): Promise<T | null>;
  setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
  /** Set only if the key does not exist. Returns true when the value was written. */
  setNx(key: string, value: unknown, ttlSeconds?: number): Promise<boolean>;
  del(key: string): Promise<void>;
  /** Append a string to a Redis-style list (RPUSH). */
  listPush(key: string, value: string): Promise<void>;
  /** Read a Redis-style list range (LRANGE). */
  listRange(key: string, start?: number, end?: number): Promise<string[]>;
  /** Increment a counter; returns the new value. Optional TTL set only when the key is created. */
  incr(key: string, ttlSeconds?: number): Promise<number>;
  /** Best-effort clear of keys with a given prefix (memory only; Redis tests use a separate prefix). */
  clearPrefix?(prefix: string): Promise<void>;
}

interface MemoryEntry {
  value: string;
  expiresAt?: number;
}

class MemoryKvStore implements KvStore {
  private readonly data = new Map<string, MemoryEntry>();
  private readonly lists = new Map<string, string[]>();

  private purge(key: string, entry: MemoryEntry): boolean {
    if (entry.expiresAt !== undefined && entry.expiresAt <= Date.now()) {
      this.data.delete(key);
      return true;
    }
    return false;
  }

  async getJson<T>(key: string): Promise<T | null> {
    const entry = this.data.get(key);
    if (!entry) return null;
    if (this.purge(key, entry)) return null;
    return JSON.parse(entry.value) as T;
  }

  async setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    this.data.set(key, {
      value: JSON.stringify(value),
      expiresAt:
        ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : undefined,
    });
  }

  async setNx(key: string, value: unknown, ttlSeconds?: number): Promise<boolean> {
    const existing = this.data.get(key);
    if (existing && !this.purge(key, existing)) return false;
    await this.setJson(key, value, ttlSeconds);
    return true;
  }

  async del(key: string): Promise<void> {
    this.data.delete(key);
    this.lists.delete(key);
  }

  async listPush(key: string, value: string): Promise<void> {
    const list = this.lists.get(key) ?? [];
    list.push(value);
    this.lists.set(key, list);
  }

  async listRange(key: string, start = 0, end = -1): Promise<string[]> {
    const list = this.lists.get(key) ?? [];
    if (list.length === 0) return [];
    const endIdx = end < 0 ? list.length + end : end;
    return list.slice(start, endIdx + 1);
  }

  async incr(key: string, ttlSeconds?: number): Promise<number> {
    const entry = this.data.get(key);
    let current = 0;
    if (entry && !this.purge(key, entry)) {
      current = Number(JSON.parse(entry.value)) || 0;
    }
    const next = current + 1;
    const isNew = !entry || this.purge(key, entry!);
    this.data.set(key, {
      value: JSON.stringify(next),
      expiresAt:
        isNew && ttlSeconds && ttlSeconds > 0
          ? Date.now() + ttlSeconds * 1000
          : entry && !isNew
            ? entry.expiresAt
            : ttlSeconds && ttlSeconds > 0
              ? Date.now() + ttlSeconds * 1000
              : undefined,
    });
    return next;
  }

  async clearPrefix(prefix: string): Promise<void> {
    for (const key of [...this.data.keys()]) {
      if (key.startsWith(prefix)) this.data.delete(key);
    }
    for (const key of [...this.lists.keys()]) {
      if (key.startsWith(prefix)) this.lists.delete(key);
    }
  }
}

class UpstashKvStore implements KvStore {
  constructor(private readonly redis: Redis) {}

  async getJson<T>(key: string): Promise<T | null> {
    const value = await this.redis.get<T>(key);
    return value ?? null;
  }

  async setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds && ttlSeconds > 0) {
      await this.redis.set(key, value, { ex: ttlSeconds });
    } else {
      await this.redis.set(key, value);
    }
  }

  async setNx(key: string, value: unknown, ttlSeconds?: number): Promise<boolean> {
    if (ttlSeconds && ttlSeconds > 0) {
      const result = await this.redis.set(key, value, { nx: true, ex: ttlSeconds });
      return result === "OK";
    }
    const result = await this.redis.set(key, value, { nx: true });
    return result === "OK";
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async listPush(key: string, value: string): Promise<void> {
    await this.redis.rpush(key, value);
  }

  async listRange(key: string, start = 0, end = -1): Promise<string[]> {
    const values = await this.redis.lrange<string>(key, start, end);
    return values ?? [];
  }

  async incr(key: string, ttlSeconds?: number): Promise<number> {
    const next = await this.redis.incr(key);
    if (next === 1 && ttlSeconds && ttlSeconds > 0) {
      await this.redis.expire(key, ttlSeconds);
    }
    return next;
  }
}

const memorySingleton = new MemoryKvStore();
let cached: KvStore | null = null;
let cachedMode: string | null = null;

function resolveMode(): "memory" | "upstash" {
  if (process.env.HIRE_MCP_KV === "memory") return "memory";
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) return "upstash";
  return "memory";
}

export function getKvStore(): KvStore {
  const mode = resolveMode();
  if (cached && cachedMode === mode) return cached;

  if (mode === "upstash") {
    const url = process.env.UPSTASH_REDIS_REST_URL!.trim();
    const token = process.env.UPSTASH_REDIS_REST_TOKEN!.trim();
    cached = new UpstashKvStore(new Redis({ url, token }));
  } else {
    cached = memorySingleton;
  }
  cachedMode = mode;
  return cached;
}

/** Test helper — forces memory KV and clears hire-mcp keys. */
export async function __resetKvForTests(): Promise<void> {
  process.env.HIRE_MCP_KV = "memory";
  cached = null;
  cachedMode = null;
  await memorySingleton.clearPrefix("hire:");
}

export function kvBackendName(): "memory" | "upstash" {
  return resolveMode();
}

/** Test helper — ping KV with a round-trip write/read. */
export async function pingKv(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const key = "hire:health";
    const token = `ok:${Date.now()}`;
    await getKvStore().setJson(key, { token }, 60);
    const read = await getKvStore().getJson<{ token: string }>(key);
    if (read?.token !== token) {
      return { ok: false, error: "KV ping mismatch" };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
