import { Router } from "express";
import { z } from "zod";
import { db } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler, pageMeta, parseIntParam } from "../../lib/http";
import { parseQuery } from "../../middleware/validate";
import { deleteStoredFile, isPublicPrefix, makeUploader, publicUrlForKey, saveFile, streamObject, MAX_UPLOAD_BYTES } from "../../lib/storage";
import { idParam } from "../../lib/params";

export const publicMediaRouter = Router();
export const adminUploadRouter = Router();
export const adminMediaRouter = Router();

const upload = makeUploader(MAX_UPLOAD_BYTES, 1);

interface MediaRow {
  id: number;
  filename: string;
  original_name: string;
  mime: string;
  size: number;
  object_key: string | null;
  created_at: string;
}

function toMedia(row: MediaRow) {
  return {
    id: row.id,
    filename: row.filename,
    originalName: row.original_name,
    mime: row.mime,
    size: row.size,
    url: row.object_key ? publicUrlForKey(row.object_key) : `/uploads/${row.filename}`,
    createdAt: row.created_at,
  };
}

publicMediaRouter.get(
  "/:filename",
  asyncHandler(async (req, res) => {
    const filename = String(req.params.filename);
    if (!/^[A-Za-z0-9._-]+$/.test(filename)) throw new ApiError(404, "File not found");
    const row = await db
      .prepare("SELECT id, filename, original_name, mime, size, object_key, created_at FROM media WHERE filename = ?")
      .get<MediaRow>(filename);
    if (!row) throw new ApiError(404, "File not found");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    await streamObject(res, { objectKey: row.object_key, url: `/uploads/${row.object_key ?? row.filename}`, filename: row.filename });
  }),
);

const listQuery = z.object({
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

adminUploadRouter.post(
  "/",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw new ApiError(400, "Fayl tanlanmagan", "NO_FILE");
    const rawPrefix = String((req.body?.prefix ?? req.query?.prefix ?? "gallery")).trim();
    if (!isPublicPrefix(rawPrefix)) {
      throw new ApiError(400, "Noto'g'ri media bo'limi", "INVALID_PREFIX");
    }
    const stored = await saveFile(file, rawPrefix);
    try {
      const inserted = await db
        .prepare(
          `INSERT INTO media (filename, original_name, mime, size, object_key)
           VALUES (?, ?, ?, ?, ?) RETURNING id, filename, original_name, mime, size, object_key, created_at`,
        )
        .one<MediaRow>(stored.filename, stored.originalName, stored.mime, stored.size, stored.objectKey);
      res.status(201).json(toMedia(inserted));
    } catch (error) {
      await deleteStoredFile(stored.objectKey);
      throw error;
    }
  }),
);

adminMediaRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuery, req);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? parseIntParam(req.query.pageSize, 40, 1, 200);
    const where = query.q ? "WHERE lower(original_name) LIKE lower(?) OR lower(filename) LIKE lower(?)" : "";
    const params = query.q ? [`%${query.q}%`, `%${query.q}%`] : [];
    const total =
      (await db.prepare(`SELECT count(*)::int AS count FROM media ${where}`).get<{ count: number }>(...params))?.count ?? 0;
    const rows = await db
      .prepare(
        `SELECT id, filename, original_name, mime, size, object_key, created_at FROM media ${where}
          ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
      )
      .all<MediaRow>(...params, pageSize, (page - 1) * pageSize);
    res.json({ items: rows.map(toMedia), pagination: pageMeta(page, pageSize, total) });
  }),
);

adminMediaRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const row = await db
      .prepare("SELECT id, filename, original_name, mime, size, object_key, created_at FROM media WHERE id = ?")
      .get<MediaRow>(id);
    if (!row) throw new ApiError(404, "Media topilmadi");
    await deleteStoredFile(row.object_key, `/uploads/${row.object_key ?? row.filename}`);
    await db.prepare("DELETE FROM media WHERE id = ?").run(id);
    res.status(204).end();
  }),
);
