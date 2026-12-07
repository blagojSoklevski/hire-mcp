import { Redis } from "@upstash/redis";

export interface KvStore {
  getJson<T>(key: string): Promise<T | null>;
  setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  /** Best-effort clear of keys with a given prefix (memory only; Redis tests use a separate prefix). */
  clearPrefix?(prefix: string): Promise<void>;
}

interface MemoryEntry {
  value: string;
  expiresAt?: number;
}

class MemoryKvStore implements KvStore {
  private readonly data = new Map<string, MemoryEntry>();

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

  async del(key: string): Promise<void> {
    this.data.delete(key);
  }

  async clearPrefix(prefix: string): Promise<void> {
    for (const key of [...this.data.keys()]) {
      if (key.startsWith(prefix)) this.data.delete(key);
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

  async del(key: string): Promise<void> {
    await this.redis.del(key);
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
