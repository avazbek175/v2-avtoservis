import { pool } from "../db";
import { migrate } from "../db/migrate";

async function main(): Promise<void> {
  const result = await migrate();
  console.log(`[migrate] applied: ${result.applied.length}, skipped: ${result.skipped.length}`);
  if (result.applied.length) console.log(`[migrate] new: ${result.applied.join(", ")}`);
}

main()
  .catch((error) => {
    console.error("[migrate] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
