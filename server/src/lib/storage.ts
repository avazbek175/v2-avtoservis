import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { Response } from "express";
import multer from "multer";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { env } from "../config/env";
import { ApiError } from "./errors";

export const PUBLIC_PREFIXES = ["services", "oils", "promotions", "gallery"] as const;
export type PublicPrefix = (typeof PUBLIC_PREFIXES)[number];
export const PRIVATE_PREFIX = "work";

export const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
export const MAX_WORK_IMAGE_BYTES = 5 * 1024 * 1024;

const MIME_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/avif": ".avif",
};

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
};

const s3Enabled = Boolean(
  env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET,
);

let s3: S3Client | null = null;
function s3Client(): S3Client {
  if (!s3) {
    s3 = new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }
  return s3;
}

export function storageMode(): "r2" | "local" {
  return s3Enabled ? "r2" : "local";
}

export function isPublicPrefix(prefix: string): prefix is PublicPrefix {
  return (PUBLIC_PREFIXES as readonly string[]).includes(prefix);
}

export function makeUploader(maxBytes: number, maxFiles = 1) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: maxFiles },
    fileFilter(_req, file, callback) {
      if (!MIME_EXT[file.mimetype]) {
        callback(new ApiError(400, "Faqat JPG, PNG, WEBP yoki AVIF rasmlar ruxsat etilgan", "INVALID_FILE_TYPE"));
        return;
      }
      callback(null, true);
    },
  });
}

export interface StoredFile {
  filename: string;
  originalName: string;
  mime: string;
  size: number;
  objectKey: string;
  url: string;
}

export function publicUrlForKey(key: string): string {
  const publicBase = env.API_BASE_URL.replace(/\/$/, "");
  if (key.startsWith(`${PRIVATE_PREFIX}/`)) {
    return `${publicBase}/api/workimages/${path.basename(key)}`;
  }
  if (s3Enabled && env.R2_PUBLIC_BASE_URL) {
    return `${env.R2_PUBLIC_BASE_URL.replace(/\/$/, "")}/${key}`;
  }
  return `${publicBase}/uploads/${key}`;
}

export async function saveFile(file: Express.Multer.File, prefix: PublicPrefix | typeof PRIVATE_PREFIX): Promise<StoredFile> {
  if (!file) throw new ApiError(400, "Fayl tanlanmagan", "NO_FILE");
  const ext = MIME_EXT[file.mimetype];
  if (!ext) throw new ApiError(400, "Fayl turi qo'llab-quvvatlanmaydi", "INVALID_FILE_TYPE");

  const filename = `${crypto.randomUUID()}${ext}`;
  const key = `${prefix}/${filename}`;

  if (s3Enabled) {
    const bucket = prefix === PRIVATE_PREFIX ? env.R2_PRIVATE_BUCKET || env.R2_BUCKET! : env.R2_BUCKET!;
    await s3Client().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        CacheControl: prefix === PRIVATE_PREFIX ? "private, max-age=0" : "public, max-age=31536000, immutable",
      }),
    );
  } else {
    const target = path.join(env.uploadsDir, prefix, filename);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, file.buffer);
  }

  return {
    filename,
    originalName: file.originalname,
    mime: file.mimetype,
    size: file.size,
    objectKey: key,
    url: publicUrlForKey(key),
  };
}

export async function deleteStoredFile(objectKey: string | null, url?: string | null): Promise<void> {
  if (objectKey && s3Enabled) {
    const bucket = objectKey.startsWith(`${PRIVATE_PREFIX}/`)
      ? env.R2_PRIVATE_BUCKET || env.R2_BUCKET!
      : env.R2_BUCKET!;
    try {
      await s3Client().send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
    } catch (error) {
      console.error("[storage] failed to delete object:", (error as Error).message);
    }
    return;
  }

  let relative: string | null = null;
  if (objectKey) relative = objectKey;
  else if (url?.startsWith("/uploads/")) relative = url.slice("/uploads/".length);
  else if (url?.startsWith("/api/workimages/")) relative = `${PRIVATE_PREFIX}/${url.slice("/api/workimages/".length)}`;
  if (!relative) return;

  const target = path.join(env.uploadsDir, relative);
  const normalized = path.resolve(target);
  const root = path.resolve(env.uploadsDir);
  if (normalized !== root && !normalized.startsWith(`${root}${path.sep}`)) return;

  try {
    await fsp.unlink(normalized);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("[storage] failed to delete local file:", (error as Error).message);
    }
  }
}

export function localPathForObjectKey(objectKey: string): string | null {
  const normalized = path.resolve(path.join(env.uploadsDir, objectKey));
  const root = path.resolve(env.uploadsDir);
  if (normalized !== root && !normalized.startsWith(`${root}${path.sep}`)) return null;
  return normalized;
}

export function isManagedUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return (
    url.startsWith("/uploads/") ||
    url.startsWith("/api/media/") ||
    url.startsWith("/api/workimages/") ||
    Boolean(s3Enabled && env.R2_PUBLIC_BASE_URL && url.startsWith(env.R2_PUBLIC_BASE_URL))
  );
}

export function contentTypeFor(filename: string): string {
  return CONTENT_TYPES[path.extname(filename).toLowerCase()] ?? "application/octet-stream";
}

/** Streams a stored object (local or R2) to the response. Used for private/proxy reads. */
export async function streamObject(res: Response, object: { objectKey: string | null; url: string; filename?: string }): Promise<void> {
  const filename = object.filename ?? path.basename(object.objectKey ?? object.url);
  res.setHeader("Content-Type", contentTypeFor(filename));

  if (s3Enabled && object.objectKey) {
    const bucket = object.objectKey.startsWith(`${PRIVATE_PREFIX}/`)
      ? env.R2_PRIVATE_BUCKET || env.R2_BUCKET!
      : env.R2_BUCKET!;
    const result = await s3Client().send(new GetObjectCommand({ Bucket: bucket, Key: object.objectKey }));
    if (!result.Body) throw new ApiError(404, "File not found");
    const stream = result.Body as NodeJS.ReadableStream;
    stream.on("error", () => res.destroy());
    stream.pipe(res);
    return;
  }

  const objectKey = object.objectKey ?? object.url.replace(/^\/uploads\//, "");
  const filePath = localPathForObjectKey(objectKey);
  if (!filePath || !fs.existsSync(filePath)) throw new ApiError(404, "File not found");
  res.sendFile(filePath);
}
