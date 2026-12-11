import { env } from "../../config/env";
import { db, getDbQueryCount, resetDbQueryCount } from "../../db";
import { checkSchema } from "../../db/migrate";
import { getReadyState } from "../../db/ready";
import { asyncHandler } from "../../lib/http";
import { storageMode } from "../../lib/storage";

export const opsHealthHandler = asyncHandler(async (_req, res) => {
  let database = "ok";
  let schema: { ok: boolean; missing: string[] } = { ok: false, missing: [] };
  try {
    await db.prepare("SELECT 1 AS ok").get();
    schema = await checkSchema();
  } catch (error) {
    database = error instanceof Error ? error.message : "unavailable";
  }
  res.json({
    status: database === "ok" ? "ok" : "degraded",
    database,
    schema,
    ready: getReadyState(),
    queries: getDbQueryCount(),
    storage: storageMode(),
    version: env.APP_VERSION,
    environment: env.NODE_ENV,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

export const diagnosticsResetHandler = asyncHandler(async (_req, res) => {
  resetDbQueryCount();
  res.json({ ok: true });
});
