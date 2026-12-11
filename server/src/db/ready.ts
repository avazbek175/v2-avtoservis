import { env } from "../config/env";
import { db } from "./index";
import { migrate } from "./migrate";
import { seed } from "./seed";
import { isPgError } from "../lib/errors";

const TRANSIENT_CODES = new Set([
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "08000", // connection_exception
  "08001", // sqlclient_unable_to_establish_sqlconnection
  "08003", // connection_does_not_exist
  "08006", // connection_failure
  "08004", // sqlserver_rejected_establishment_of_sqlconnection
  "53300", // too_many_connections
  "40001", // serialization_failure
]);

const TRANSIENT_MESSAGES = [
  "connection terminated",
  "connection reset",
  "timeout",
  "econnrefused",
  "econnreset",
  "etimedout",
  "eai_again",
  "socket hang up",
];

export function isTransientDbError(error: unknown): boolean {
  if (isPgError(error) && error.code && TRANSIENT_CODES.has(error.code)) return true;
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return TRANSIENT_MESSAGES.some((m) => message.includes(m));
}

async function withDbRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientDbError(error) || attempt === 4) break;
      const delay = Math.min(env.DB_STARTUP_RETRY_MS * attempt, 3000);
      console.warn(`[startup] ${label} failed (attempt ${attempt}), retrying in ${delay}ms:`, errorMessage(error));
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

export async function pruneSessions(): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
}

async function runStartup(): Promise<void> {
  await withDbRetry("migrate", () => migrate());
  await withDbRetry("seed", () => seed());
  await withDbRetry("session-prune", () => pruneSessions());
}

let ready = false;
let inflight: Promise<boolean> | null = null;
let failures = 0;
let nextAttemptAt = 0;
let lastError: string | null = null;

export function getReadyState() {
  return { ready, failures, nextAttemptAt, lastError };
}

/**
 * Self-healing readiness gate.
 * - successful startup is latched;
 * - failures are retried on a later request with exponential backoff;
 * - concurrent requests await the same startup run.
 */
export function ensureReady(): Promise<boolean> {
  if (ready) return Promise.resolve(true);
  if (inflight) return inflight;
  if (Date.now() < nextAttemptAt) return Promise.resolve(false);

  inflight = (async () => {
    try {
      await runStartup();
      ready = true;
      failures = 0;
      lastError = null;
      console.log("[startup] database ready");
      return true;
    } catch (error) {
      failures += 1;
      lastError = errorMessage(error);
      const delay = Math.min(
        env.DB_STARTUP_RETRY_MS * 2 ** Math.min(failures - 1, 6),
        env.DB_STARTUP_RETRY_MAX_MS,
      );
      nextAttemptAt = Date.now() + delay;
      console.error(`[startup] database not ready (retry in ${delay}ms):`, lastError);
      return false;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

/** Test/bootstrap helper: waits until ready, throwing the last startup error. */
export async function waitForReady(): Promise<void> {
  const ok = await ensureReady();
  if (!ok) throw new Error(lastError ?? "Database is not ready");
}

export function markNotReady(): void {
  ready = false;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
