import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { PERMISSIONS } from "@avtoservis/shared";
import { db } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler, pageMeta, parseIntParam } from "../../lib/http";
import { toUserDTO, type UserRow } from "../../lib/dto";
import { parseBody, parseQuery } from "../../middleware/validate";
import { idParam } from "../../lib/params";
import { revokeUserSessions } from "../../auth/tokens";
import { assertEmailAvailable, assertUsernameAvailable, passwordSchema, usernameSchema } from "../auth/auth.routes";

const router = Router();
const SELECT_USER = `SELECT id, full_name, username, email, role, permissions, is_active, created_at FROM users`;
const permissionSchema = z.enum(PERMISSIONS);

const createSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  username: usernameSchema,
  email: z.union([z.string().trim().email().max(254), z.literal("")]).optional(),
  password: passwordSchema,
  permissions: z.array(permissionSchema).max(PERMISSIONS.length).optional().default(["worklogs"]),
});

const updateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.union([z.string().trim().email().max(254), z.literal("")]).optional(),
  password: passwordSchema.optional(),
  permissions: z.array(permissionSchema).max(PERMISSIONS.length).optional(),
  isActive: z.boolean().optional(),
});

const listQuery = z.object({
  q: z.string().trim().max(120).optional(),
  active: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuery, req);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? parseIntParam(req.query.pageSize, 50, 1, 200);
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.q) {
      where.push("(lower(full_name) LIKE lower(?) OR lower(username) LIKE lower(?) OR lower(coalesce(email,'')) LIKE lower(?))");
      params.push(`%${query.q}%`, `%${query.q}%`, `%${query.q}%`);
    }
    if (query.active) {
      where.push("is_active = ?");
      params.push(query.active === "true");
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = (await db.prepare(`SELECT count(*)::int AS count FROM users ${clause}`).get<{ count: number }>(...params))?.count ?? 0;
    const rows = await db
      .prepare(`${SELECT_USER} ${clause} ORDER BY role DESC, full_name ASC LIMIT ? OFFSET ?`)
      .all<UserRow>(...params, pageSize, (page - 1) * pageSize);
    res.json({ items: rows.map(toUserDTO), pagination: pageMeta(page, pageSize, total) });
  }),
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req);
    const email = input.email?.trim() ? input.email.trim() : null;
    await assertUsernameAvailable(input.username);
    await assertEmailAvailable(email);
    const hash = await bcrypt.hash(input.password, 10);
    const inserted = await db
      .prepare(
        `INSERT INTO users (full_name, username, email, password_hash, role, permissions, is_active)
         VALUES (?, ?, ?, ?, 'master', ?, TRUE) RETURNING id`,
      )
      .one<{ id: number }>(input.fullName, input.username, email, hash, JSON.stringify(input.permissions));
    const row = await db.prepare(`${SELECT_USER} WHERE id = ?`).get<UserRow>(inserted.id);
    res.status(201).json(toUserDTO(row!));
  }),
);

router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(updateSchema, req);
    const current = await db.prepare(`${SELECT_USER} WHERE id = ?`).get<UserRow>(id);
    if (!current) throw new ApiError(404, "Foydalanuvchi topilmadi");

    if (input.isActive === false && id === req.user!.id) {
      throw new ApiError(400, "O'zingizni deaktivatsiya qila olmaysiz", "SELF_DEACTIVATION");
    }
    if (input.email !== undefined) {
      const email = input.email.trim() ? input.email.trim() : null;
      if (email && email.toLowerCase() !== (current.email ?? "").toLowerCase()) {
        await assertEmailAvailable(email);
      }
    }

    const fullName = input.fullName ?? current.full_name;
    const email = input.email === undefined ? current.email : input.email.trim() ? input.email.trim() : null;
    const permissions = input.permissions ?? (JSON.parse(current.permissions || "[]") as string[]);
    const isActive = input.isActive ?? current.is_active;
    let hash: string | undefined;
    if (input.password) hash = await bcrypt.hash(input.password, 10);

    await db
      .prepare(
        `UPDATE users SET full_name = ?, email = ?, permissions = ?, is_active = ?${hash ? ", password_hash = ?" : ""} WHERE id = ?`,
      )
      .run(
        fullName,
        email,
        JSON.stringify(permissions),
        isActive,
        ...(hash ? [hash] : []),
        id,
      );

    // Password change / deactivation invalidates all active sessions.
    if (hash || input.isActive === false) await revokeUserSessions(id);

    const updated = await db.prepare(`${SELECT_USER} WHERE id = ?`).get<UserRow>(id);
    res.json(toUserDTO(updated!));
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    if (id === req.user!.id) {
      throw new ApiError(400, "O'zingizni o'chira olmaysiz", "SELF_DELETE");
    }
    const user = await db.prepare("SELECT id, role FROM users WHERE id = ?").get<{ id: number; role: string }>(id);
    if (!user) throw new ApiError(404, "Foydalanuvchi topilmadi");

    if (user.role === "super_admin") {
      const saCount = await db
        .prepare("SELECT count(*)::int AS count FROM users WHERE role = 'super_admin' AND is_active = TRUE")
        .get<{ count: number }>();
      if ((saCount?.count ?? 0) <= 1) {
        throw new ApiError(400, "Oxirgi super adminni o'chirib bo'lmaydi", "LAST_SUPER_ADMIN");
      }
    }

    const logs = await db.prepare("SELECT count(*)::int AS count FROM work_logs WHERE master_id = ?").get<{ count: number }>(id);
    if ((logs?.count ?? 0) > 0) {
      throw new ApiError(
        409,
        "Bu ustada ish tarixi mavjud. Tarixni saqlash uchun uni deaktivatsiya qiling.",
        "USER_HAS_HISTORY",
      );
    }

    await revokeUserSessions(id);
    await db.prepare("DELETE FROM users WHERE id = ?").run(id);
    res.status(204).end();
  }),
);

export default router;
