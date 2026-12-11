import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const INFO_FILE = path.join(HERE, ".pg.json");
const DATA_DIR = path.join(HERE, ".pgdata");
const DB_NAME = "avtoservis_test";
const USER = "postgres";
const PASSWORD = "postgres";

let postgres: EmbeddedPostgres | undefined;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

export async function setup(): Promise<void> {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  const port = await freePort();

  postgres = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: USER,
    password: PASSWORD,
    port,
    persistent: false,
    autoRehydrateSymlinks: true,
    onLog: () => {},
    onError: () => {},
  });

  await postgres.initialise();
  await postgres.start();
  await postgres.createDatabase(DB_NAME);

  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = `postgres://${USER}:${PASSWORD}@127.0.0.1:${port}/${DB_NAME}`;
  process.env.JWT_SECRET = "test-jwt-secret-that-is-long-enough-123456";

  const { migrate } = await import("../src/db/migrate");
  const { seed } = await import("../src/db/seed");
  const { pool } = await import("../src/db/pool");

  await migrate();
  await seed();
  await pool.end();

  fs.writeFileSync(INFO_FILE, JSON.stringify({ port, database: DB_NAME, user: USER, password: PASSWORD }), "utf8");
}

export async function teardown(): Promise<void> {
  try {
    await postgres?.stop();
  } catch {
    /* already stopped */
  }
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  fs.rmSync(INFO_FILE, { force: true });
}
