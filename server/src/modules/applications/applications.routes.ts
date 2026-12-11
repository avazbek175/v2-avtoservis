import { Router } from "express";
import { z } from "zod";
import { db } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler, pageMeta } from "../../lib/http";
import { parseBody, parseQuery } from "../../middleware/validate";
import { idParam } from "../../lib/params";
import { toUserDTO, type UserRow } from "../../lib/dto";

const router = Router();

const listQuery = z.object({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

const rejectSchema = z.object({
  reason: z.string().trim().max(500).optional().default(""),
});

const SELECT_APP = `
  SELECT id, full_name, phone, email, username, specialty, message, status,
         rejection_reason, created_at, reviewed_at, reviewed_by
    FROM master_applications`;

interface AppRow {
  id: number;
  full_name: string;
  phone: string;
  email: string | null;
  username: string;
  specialty: string | null;
  message: string | null;
  status: "pending" | "approved" | "rejected";
  rejection_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: number | null;
}

function toApplication(row: AppRow) {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    username: row.username,
    specialty: row.specialty ?? "",
    message: row.message ?? "",
    status: row.status,
    rejectionReason: row.rejection_reason,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    reviewedBy: row.reviewed_by,
  };
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuery, req);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.status) {
      where.push("status = ?");
      params.push(query.status);
    }
    if (query.q) {
      where.push("(lower(full_name) LIKE lower(?) OR lower(username) LIKE lower(?) OR phone LIKE ?)");
      params.push(`%${query.q}%`, `%${query.q}%`, `%${query.q}%`);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total =
      (await db.prepare(`SELECT count(*)::int AS count FROM master_applications ${clause}`).get<{ count: number }>(...params))
        ?.count ?? 0;
    const rows = await db
      .prepare(`${SELECT_APP} ${clause} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all<AppRow>(...params, pageSize, (page - 1) * pageSize);
    res.json({ items: rows.map(toApplication), pagination: pageMeta(page, pageSize, total) });
  }),
);

router.post(
  "/:id/approve",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const created = await db.transaction(async (tx) => {
      const app = await tx
        .prepare("SELECT * FROM master_applications WHERE id = ? FOR UPDATE")
        .get<{
          id: number;
          full_name: string;
          email: string | null;
          username: string;
          password_hash: string;
          status: string;
        }>(id);
      if (!app) throw new ApiError(404, "Ariza topilmadi");
      if (app.status !== "pending") throw new ApiError(409, "Ariza allaqachon ko'rib chiqilgan", "APPLICATION_REVIEWED");

      const userExists = await tx.prepare("SELECT id FROM users WHERE lower(username) = lower(?)").get(app.username);
      if (userExists) throw new ApiError(409, "Bu login allaqachon band", "USERNAME_TAKEN");
      if (app.email) {
        const emailExists = await tx
          .prepare("SELECT id FROM users WHERE lower(email) = lower(?)")
          .get(app.email);
        if (emailExists) throw new ApiError(409, "Bu email allaqachon band", "EMAIL_TAKEN");
      }

      const inserted = await tx
        .prepare(
          `INSERT INTO users (full_name, username, email, password_hash, role, permissions, is_active)
           VALUES (?, ?, ?, ?, 'master', '["worklogs"]', TRUE) RETURNING id`,
        )
        .one<{ id: number }>(app.full_name, app.username, app.email, app.password_hash);

      await tx
        .prepare(
          `UPDATE master_applications
              SET status = 'approved', reviewed_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS'), reviewed_by = ?
            WHERE id = ?`,
        )
        .run(req.user!.id, id);

      return inserted.id;
    });

    const row = await db
      .prepare(
        "SELECT id, full_name, username, email, role, permissions, is_active, created_at FROM users WHERE id = ?",
      )
      .get<UserRow>(created);
    res.status(201).json(toUserDTO(row!));
  }),
);

router.post(
  "/:id/reject",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(rejectSchema, req);
    const app = await db.prepare("SELECT id, status FROM master_applications WHERE id = ?").get<{ id: number; status: string }>(id);
    if (!app) throw new ApiError(404, "Ariza topilmadi");
    if (app.status !== "pending") throw new ApiError(409, "Ariza allaqachon ko'rib chiqilgan", "APPLICATION_REVIEWED");
    await db
      .prepare(
        `UPDATE master_applications
            SET status = 'rejected', rejection_reason = ?,
                reviewed_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS'), reviewed_by = ?
          WHERE id = ?`,
      )
      .run(input.reason || null, req.user!.id, id);
    res.json({ ok: true });
  }),
);

export default router;
