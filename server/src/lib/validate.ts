import { z } from "zod";

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isSafeLink(value: string): boolean {
  if (!value) return true;
  if (value.startsWith("#") || value.startsWith("/")) return !value.includes("\\");
  if (value.startsWith("mailto:") || value.startsWith("tel:")) return true;
  return isHttpUrl(value);
}

export function isSafeMediaUrl(value: string): boolean {
  if (!value) return true;
  if (value.startsWith("/uploads/") || value.startsWith("/api/workimages/")) return true;
  return isHttpUrl(value);
}

export const text = (max: number) => z.string().trim().max(max);
export const requiredText = (max: number) => text(max).min(1, "Required");
export const emailString = z.union([z.string().trim().email().max(254), z.literal("")]);
export const phoneString = text(40);
export const colorString = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Expected #RRGGBB color");
export const mediaUrl = z
  .string()
  .trim()
  .max(2048)
  .refine(isSafeMediaUrl, "Unsafe media URL")
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? null : v));
export const linkUrl = z
  .string()
  .trim()
  .max(2048)
  .refine(isSafeLink, "Unsafe link URL");

export function safeHexColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

/** Parses a potentially user supplied id list/route param. */
export function parseId(value: unknown): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new z.ZodError([]);
  return id;
}
