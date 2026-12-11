import { pool } from "../db";
import { seed } from "../db/seed";

async function main(): Promise<void> {
  await seed();
  console.log("[seed] done");
}

main()
  .catch((error) => {
    console.error("[seed] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
