import type { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import { ZodError } from "zod";
import { ApiError, isPgError } from "../lib/errors";
import { env } from "../config/env";

export function apiNotFound(_req: Request, res: Response): void {
  res.status(404).json({ error: "API route not found", code: "NOT_FOUND" });
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (error instanceof ApiError) {
    if (error.code === "RATE_LIMITED") {
      const seconds = (error.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds;
      if (seconds) res.setHeader("Retry-After", String(seconds));
    }
    res.status(error.status).json({ error: error.message, code: error.code, details: error.details });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    });
    return;
  }

  if (error instanceof MulterError) {
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "Fayl hajmi ruxsat etilganidan katta"
        : error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE"
          ? "Fayllar soni yoki maydoni noto'g'ri"
          : "Fayl yuklashda xatolik";
    res.status(400).json({ error: message, code: "UPLOAD_ERROR" });
    return;
  }

  if (isPgError(error)) {
    switch (error.code) {
      case "23505":
        res.status(409).json({ error: "Bunday qiymat allaqachon mavjud", code: "DUPLICATE" });
        return;
      case "23514":
        res.status(409).json({ error: "Biznes qoidasi buzildi (ma'lumotlar chegarasi)", code: "CONSTRAINT_VIOLATION" });
        return;
      case "23503":
        res.status(409).json({ error: "Bu yozuv boshqa ma'lumotlarga bog'langan", code: "FOREIGN_KEY_VIOLATION" });
        return;
      case "22P02":
      case "22003":
        res.status(400).json({ error: "Noto'g'ri qiymat kiritilgan", code: "INVALID_VALUE" });
        return;
      default:
        break;
    }
  }

  const status =
    typeof error === "object" && error !== null && "status" in error
      ? Number((error as { status: unknown }).status)
      : 500;
  const message = error instanceof Error ? error.message : "Internal server error";

  if (status >= 400 && status < 500) {
    res.status(status).json({ error: message, code: "CLIENT_ERROR" });
    return;
  }

  console.error(`[error] ${req.method} ${req.originalUrl}:`, error);
  res.status(500).json({
    error: env.isProd ? "Internal server error" : message,
    code: "INTERNAL_ERROR",
  });
}
