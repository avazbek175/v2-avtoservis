import type { Request } from "express";
import type { z } from "zod";
import { ApiError } from "../lib/errors";

export function parseBody<T extends z.ZodTypeAny>(schema: T, req: Request): z.infer<T> {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    throw new ApiError(
      400,
      "Ma'lumotlar noto'g'ri kiritilgan",
      "VALIDATION_ERROR",
      result.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    );
  }
  return result.data;
}

export function parseQuery<T extends z.ZodTypeAny>(schema: T, req: Request): z.infer<T> {
  const result = schema.safeParse(req.query ?? {});
  if (!result.success) {
    throw new ApiError(
      400,
      "So'rov parametrlari noto'g'ri",
      "VALIDATION_ERROR",
      result.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    );
  }
  return result.data;
}
