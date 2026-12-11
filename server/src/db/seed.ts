import { pool } from "./pool";
import { DEFAULT_SERVICES, DEFAULT_SETTINGS, SETTING_KEYS } from "../lib/settings";

const SEED_LOCK_ID = 728411905518;

/**
 * Idempotent seed: safe to run on every cold start and concurrently with other
 * instances (guarded by a transaction-scoped advisory lock).
 */
export async function seed(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [SEED_LOCK_ID]);

    for (const key of SETTING_KEYS) {
      await client.query(
        `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(DEFAULT_SETTINGS[key])],
      );
    }

    const countResult = await client.query<{ count: string }>("SELECT count(*)::text AS count FROM services");
    if (Number(countResult.rows[0]?.count ?? 0) === 0) {
      for (const service of DEFAULT_SERVICES) {
        await client.query(
          `INSERT INTO services (name, description, benefits, icon, price, sort_order, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
          [
            service.name,
            service.description,
            JSON.stringify(service.benefits),
            service.icon,
            service.price,
            service.sortOrder,
          ],
        );
      }
      console.log(`[seed] inserted ${DEFAULT_SERVICES.length} default services`);
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
