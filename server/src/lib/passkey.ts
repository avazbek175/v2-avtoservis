import crypto from "node:crypto";
import type { Request } from "express";
import { env } from "../config/env";
import { ApiError } from "./errors";
import { assertPassKeyAllowed, recordPassKeyFailure } from "../middleware/rateLimit";

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

/**
 * Validates the archive/purge pass key. Wrong attempts are rate limited per
 * session+IP. The key itself is never logged or echoed back.
 */
export async function assertPassKey(req: Request): Promise<void> {
  const configured = env.DEBT_DELETE_PASS_KEY;
  if (!configured) {
    throw new ApiError(503, "Pass-key sozlanmagan (DEBT_DELETE_PASS_KEY)", "PASS_KEY_NOT_CONFIGURED");
  }
  const body = req.body as { pass_key?: unknown } | undefined;
  const header = req.header("x-debt-pass-key");
  const provided = (header ?? (typeof body?.pass_key === "string" ? body.pass_key : "")).trim();
  if (!provided) {
    throw new ApiError(403, "Pass-key noto'g'ri", "INVALID_PASS_KEY");
  }

  const sessionId = req.tokenId ?? `user:${req.user?.id ?? "anonymous"}`;
  const ip = req.ip ?? "unknown";
  await assertPassKeyAllowed(sessionId, ip);
  if (!safeEqual(provided, configured)) {
    await recordPassKeyFailure(sessionId, ip);
    throw new ApiError(403, "Pass-key noto'g'ri", "INVALID_PASS_KEY");
  }
}
