import pg from "pg";
import { env } from "../config/env";

const { Pool, types } = pg;

// v1 stored BIGINT/NUMERIC values that should surface as JS numbers in the API.
// MONEY_MAX (1e12) and id ranges stay well inside Number.MAX_SAFE_INTEGER.
types.setTypeParser(20, (value: string | null) => (value === null ? null : Number(value)));
types.setTypeParser(1700, (value: string | null) => (value === null ? null : Number(value)));

function sslConfig(): false | { rejectUnauthorized: boolean } {
  if (env.DATABASE_SSL === "false") return false;
  if (env.DATABASE_SSL === "true") return { rejectUnauthorized: false };
  try {
    const host = new URL(env.DATABASE_URL).hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") return false;
  } catch {
    /* fall through to SSL */
  }
  return { rejectUnauthorized: false };
}

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: env.DB_IDLE_TIMEOUT_MS,
  connectionTimeoutMillis: env.DB_CONNECT_TIMEOUT_MS,
  ssl: sslConfig(),
});

pool.on("error", (error) => {
  // Idle client errors must never crash the process.
  console.error("[db] idle client error:", error.message);
});
