import { createApp } from "./app";
import { assertProductionConfig } from "./auth/config";
import { env } from "./config/env";
import { pool } from "./db";
import { ensureReady } from "./db/ready";

assertProductionConfig();

const app = createApp();

if (!process.env.VERCEL) {
  const server = app.listen(env.PORT, () => {
    console.log(`[server] AvtoServis v2 listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
    // Kick startup migration/seed in the background; requests are gated.
    void ensureReady();
  });

  const shutdown = (signal: string) => {
    console.log(`[server] ${signal} received, shutting down`);
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

export default app;
