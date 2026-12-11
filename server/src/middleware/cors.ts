import type { CorsOptions } from "cors";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";

const allowedOrigins = env.CLIENT_ORIGIN.split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // curl / mobile / server-to-server
  if (allowedOrigins.includes("*")) return true;
  return allowedOrigins.includes(origin.replace(/\/$/, ""));
}

/** Rejects disallowed browser origins before any auth/rate-limit work happens. */
export function corsGuard(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    res.status(403).json({ error: "CORS: origin not allowed", code: "CORS_FORBIDDEN" });
    return;
  }
  next();
}

export const corsOptions: CorsOptions = {
  origin(origin, callback) {
    callback(null, isAllowedOrigin(origin));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Debt-Pass-Key"],
  exposedHeaders: ["Content-Disposition"],
  maxAge: 86_400,
};
