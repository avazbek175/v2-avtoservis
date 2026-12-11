import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool";
import { isPgError } from "../lib/errors";

const MIGRATIONS_DIR = path.resolve(fileURLToPath(new URL("../../migrations", import.meta.url)));
const MIGRATION_LOCK_ID = 728411905517;

const IDEMPOTENT_ERROR_CODES = new Set([
  "42P07", // duplicate_table / relation already exists
  "42710", // duplicate_object
  "42701", // duplicate_column
  "42P06", // duplicate_schema
  "23505", // unique_violation (schema_migrations race)
]);

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

function migrationFiles(): string[] {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));
}

export async function migrate(): Promise<MigrationResult> {
  const files = migrationFiles();
  const client = await pool.connect();
  const applied: string[] = [];
  const skipped: string[] = [];

  try {
    // Session-level advisory lock serialises concurrent cold starts / deploys.
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD HH24:MI:SS')
      )
    `);

    const existing = new Set(
      (await client.query<{ filename: string }>("SELECT filename FROM schema_migrations")).rows.map((r) => r.filename),
    );

    for (const file of files) {
      if (existing.has(file)) {
        skipped.push(file);
        continue;
      }
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING", [file]);
        await client.query("COMMIT");
        applied.push(file);
        console.log(`[migrate] applied ${file}`);
      } catch (error) {
        await client.query("ROLLBACK");
        if (isPgError(error) && error.code && IDEMPOTENT_ERROR_CODES.has(error.code)) {
          // Schema already contains the object: treat migration as applied.
          await client.query("INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING", [file]);
          skipped.push(file);
          console.warn(`[migrate] ${file} skipped as idempotent (${error.code})`);
        } else {
          throw error;
        }
      }
    }
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
    } catch {
      /* connection may be gone */
    }
    client.release();
  }

  return { applied, skipped };
}

const EXPECTED_COLUMNS: Record<string, string[]> = {
  users: ["id", "username", "role", "permissions", "is_active"],
  services: ["id", "name", "price_amount", "price_currency", "is_active"],
  settings: ["key", "value"],
  work_logs: ["id", "master_id", "currency", "price", "status"],
  debt_payments: ["id", "debt_id", "amount", "currency"],
  expenses: ["id", "total_amount", "paid_amount", "currency"],
  inventory_movements: ["id", "product_id", "product_name", "quantity", "before_quantity", "after_quantity"],
  service_materials: ["id", "work_log_id", "product_id", "product_name", "quantity"],
};

/** Used by /api/admin/health to surface an out-of-date schema early. */
export async function checkSchema(): Promise<{ ok: boolean; missing: string[] }> {
  const rows = await pool.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
  );
  const present = new Set(rows.rows.map((r) => `${r.table_name}.${r.column_name}`));
  const missing: string[] = [];
  for (const [table, columns] of Object.entries(EXPECTED_COLUMNS)) {
    for (const column of columns) {
      if (!present.has(`${table}.${column}`)) missing.push(`${table}.${column}`);
    }
  }
  return { ok: missing.length === 0, missing };
}
