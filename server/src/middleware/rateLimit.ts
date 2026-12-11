import crypto from "node:crypto";
import Redis from "ioredis";
import { env } from "../config/env";
import { ApiError } from "../lib/errors";

interface Counter {
  count: number;
  ttlMs: number;
}

interface RateStore {
  hit(key: string, windowMs: number): Promise<Counter>;
  peek(key: string): Promise<Counter>;
  reset(key: string): Promise<void>;
}

class MemoryStore implements RateStore {
  private map = new Map<string, { count: number; expiresAt: number }>();

  private sweep(): void {
    if (this.map.size < 5000) return;
    const now = Date.now();
    for (const [key, value] of this.map) {
      if (value.expiresAt <= now) this.map.delete(key);
    }
  }

  async hit(key: string, windowMs: number): Promise<Counter> {
    this.sweep();
    const now = Date.now();
    const existing = this.map.get(key);
    if (!existing || existing.expiresAt <= now) {
      const entry = { count: 1, expiresAt: now + windowMs };
      this.map.set(key, entry);
      return { count: 1, ttlMs: windowMs };
    }
    existing.count += 1;
    return { count: existing.count, ttlMs: existing.expiresAt - now };
  }

  async peek(key: string): Promise<Counter> {
    const now = Date.now();
    const existing = this.map.get(key);
    if (!existing || existing.expiresAt <= now) {
      if (existing) this.map.delete(key);
      return { count: 0, ttlMs: 0 };
    }
    return { count: existing.count, ttlMs: existing.expiresAt - now };
  }

  async reset(key: string): Promise<void> {
    this.map.delete(key);
  }
}

const LUA_HIT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local t = redis.call('PTTL', KEYS[1])
if t < 0 then t = tonumber(ARGV[1]) end
return {c, t}
`;

/** Shared store for multi-instance deployments. Enabled by setting REDIS_URL. */
class RedisStore implements RateStore {
  private client: Redis;

  constructor(url: string) {
    this.client = new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: false });
    this.client.on("error", (error) => console.error("[rate-limit] redis error:", error.message));
  }

  async hit(key: string, windowMs: number): Promise<Counter> {
    const [count, ttl] = (await this.client.eval(LUA_HIT, 1, key, String(windowMs))) as [number, number];
    return { count: Number(count), ttlMs: Number(ttl) };
  }

  async peek(key: string): Promise<Counter> {
    const [value, ttl] = await this.client.multi().get(key).pttl(key).exec() as Array<[Error | null, unknown]>;
    const count = value?.[1] ? Number(value[1]) : 0;
    const ttlMs = ttl?.[1] && Number(ttl[1]) > 0 ? Number(ttl[1]) : 0;
    return { count, ttlMs };
  }

  async reset(key: string): Promise<void> {
    await this.client.del(key);
  }
}

const memory = new MemoryStore();
let redisStore: RedisStore | null = null;
let redisInitialised = false;

function store(): RateStore {
  if (!env.REDIS_URL) return memory;
  if (!redisInitialised) {
    redisInitialised = true;
    redisStore = new RedisStore(env.REDIS_URL);
  }
  return redisStore ?? memory;
}

async function safe<T>(fn: (s: RateStore) => Promise<T>): Promise<T> {
  try {
    return await fn(store());
  } catch (error) {
    console.error("[rate-limit] shared store unavailable, using memory:", (error as Error).message);
    return fn(memory);
  }
}

function hash(value: string): string {
  return crypto.createHash("sha256").update(value.trim().toLowerCase()).digest("hex").slice(0, 32);
}

function rateError(retryAfterMs: number): ApiError {
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return new ApiError(429, `Juda ko'p urinish. ${seconds} soniyadan keyin qayta urinib ko'ring.`, "RATE_LIMITED", {
    retryAfterSeconds: seconds,
  });
}

const loginAccountKey = (username: string) => `rl:login:acct:${hash(username)}`;
const loginIpKey = (ip: string) => `rl:login:ip:${hash(ip)}`;

export async function assertLoginAllowed(username: string, ip: string): Promise<void> {
  const [account, byIp] = await safe((s) =>
    Promise.all([s.peek(loginAccountKey(username)), s.peek(loginIpKey(ip))]),
  );
  const accountBlocked = account.count >= env.LOGIN_RATE_LIMIT_MAX;
  const ipBlocked = byIp.count >= env.LOGIN_RATE_LIMIT_IP_MAX;
  if (accountBlocked || ipBlocked) {
    throw rateError(Math.max(account.ttlMs, byIp.ttlMs, 1000));
  }
}

export async function recordLoginFailure(username: string, ip: string): Promise<void> {
  await safe((s) =>
    Promise.all([
      s.hit(loginAccountKey(username), env.LOGIN_RATE_WINDOW_MS),
      s.hit(loginIpKey(ip), env.LOGIN_RATE_WINDOW_MS),
    ]),
  );
}

export async function clearLoginAccount(username: string): Promise<void> {
  await safe((s) => s.reset(loginAccountKey(username)));
}

const passKeyKey = (sessionId: string, ip: string) => `rl:passkey:${hash(sessionId)}:${hash(ip)}`;

export async function assertPassKeyAllowed(sessionId: string, ip: string): Promise<void> {
  const counter = await safe((s) => s.peek(passKeyKey(sessionId, ip)));
  if (counter.count >= env.DEBT_DELETE_RATE_LIMIT_MAX) {
    throw rateError(counter.ttlMs || env.DEBT_DELETE_RATE_WINDOW_MS);
  }
}

export async function recordPassKeyFailure(sessionId: string, ip: string): Promise<void> {
  await safe((s) => s.hit(passKeyKey(sessionId, ip), env.DEBT_DELETE_RATE_WINDOW_MS));
}
