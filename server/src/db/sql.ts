import type { Pool, PoolClient } from "pg";
import { env } from "../config/env";

export type SqlParam = unknown;

export interface QueryResult<T = Row> {
  rows: T[];
  rowCount: number;
  changes: number;
}

export type Row = Record<string, any>;

export interface Statement {
  sql: string;
  get<T = Row>(...params: SqlParam[]): Promise<T | undefined>;
  all<T = Row>(...params: SqlParam[]): Promise<T[]>;
  one<T = Row>(...params: SqlParam[]): Promise<T>;
  run<T = Row>(...params: SqlParam[]): Promise<QueryResult<T>>;
}

export interface DbApi {
  query<T = Row>(sql: string, params?: SqlParam[]): Promise<QueryResult<T>>;
  prepare(sql: string): Statement;
  transaction<T>(fn: (tx: DbApi) => Promise<T>): Promise<T>;
  raw: Pool;
}

let dbQueryCount = 0;

export function getDbQueryCount(): number {
  return dbQueryCount;
}

export function resetDbQueryCount(): void {
  dbQueryCount = 0;
}

/**
 * Converts SQLite style `?` placeholders to PostgreSQL `$1..$n`.
 * Skips quoted strings, quoted identifiers, line comments and block comments.
 */
export function toPgPlaceholders(sql: string): string {
  let out = "";
  let index = 0;
  let paramIndex = 0;
  let state: "normal" | "single" | "double" | "line" | "block" = "normal";

  while (index < sql.length) {
    const ch = sql[index];
    const next = sql[index + 1];

    if (state === "normal") {
      if (ch === "'") {
        state = "single";
        out += ch;
      } else if (ch === '"') {
        state = "double";
        out += ch;
      } else if (ch === "-" && next === "-") {
        state = "line";
        out += ch;
      } else if (ch === "/" && next === "*") {
        state = "block";
        out += ch;
      } else if (ch === "?") {
        out += `$${++paramIndex}`;
      } else {
        out += ch;
      }
    } else if (state === "single") {
      out += ch;
      if (ch === "'" && next === "'") {
        out += next;
        index++;
      } else if (ch === "'") {
        state = "normal";
      }
    } else if (state === "double") {
      out += ch;
      if (ch === '"' && next === '"') {
        out += next;
        index++;
      } else if (ch === '"') {
        state = "normal";
      }
    } else if (state === "line") {
      out += ch;
      if (ch === "\n") state = "normal";
    } else {
      out += ch;
      if (ch === "*" && next === "/") {
        out += next;
        index++;
        state = "normal";
      }
    }
    index++;
  }

  return out;
}

const statementCache = new Map<string, string>();
const MAX_CACHE = 500;

function compile(sql: string): string {
  const cached = statementCache.get(sql);
  if (cached) return cached;
  const compiled = toPgPlaceholders(sql);
  if (statementCache.size >= MAX_CACHE) statementCache.clear();
  statementCache.set(sql, compiled);
  return compiled;
}

function makeStatement(executor: (text: string, params: SqlParam[]) => Promise<QueryResult<any>>, sql: string): Statement {
  const text = compile(sql);
  const run = async <T = Row>(...params: SqlParam[]): Promise<QueryResult<T>> => {
    const result = await executor(text, params);
    return result as QueryResult<T>;
  };
  return {
    sql: text,
    run,
    async get<T = Row>(...params: SqlParam[]) {
      const result = await run<T>(...params);
      return result.rows[0];
    },
    async all<T = Row>(...params: SqlParam[]) {
      const result = await run<T>(...params);
      return result.rows;
    },
    async one<T = Row>(...params: SqlParam[]) {
      const result = await run<T>(...params);
      if (!result.rows[0]) throw new Error(`Expected one row from query: ${text}`);
      return result.rows[0];
    },
  };
}

async function execute(poolOrClient: Pool | PoolClient, text: string, params: SqlParam[]): Promise<QueryResult<any>> {
  const started = Date.now();
  const result = await poolOrClient.query(text, params.map((p) => (p === undefined ? null : p)));
  dbQueryCount++;
  if (env.DB_TRACE_QUERIES) {
    const duration = Date.now() - started;
    console.log(`[sql] ${duration}ms rows=${result.rowCount ?? 0} :: ${text.replace(/\s+/g, " ").slice(0, 220)}`);
  }
  return { rows: result.rows, rowCount: result.rowCount ?? 0, changes: result.rowCount ?? 0 };
}

function makeApi(poolOrClient: Pool | PoolClient, isPool: boolean): DbApi {
  const api: DbApi = {
    query: (text, params = []) => execute(poolOrClient, text, params),
    prepare: (sql) => makeStatement((text, params) => execute(poolOrClient, text, params), sql),
    transaction: async (fn) => {
      if (!isPool) throw new Error("Nested transactions are not supported; use the provided tx object");
      const client = await (poolOrClient as Pool).connect();
      try {
        await client.query("BEGIN");
        const tx: DbApi = {
          query: (text, params = []) => execute(client, text, params),
          prepare: (sql) => makeStatement((text, params) => execute(client, text, params), sql),
          transaction: async () => {
            throw new Error("Nested transactions are not supported");
          },
          raw: poolOrClient as Pool,
        };
        const result = await fn(tx);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch {
          /* ignore rollback errors */
        }
        throw error;
      } finally {
        client.release();
      }
    },
    raw: poolOrClient as Pool,
  };
  return api;
}

export function createDb(pool: Pool): DbApi {
  return makeApi(pool, true);
}

export function createTxApi(client: PoolClient): DbApi {
  return makeApi(client, false);
}
