import { Router } from "express";
import { z } from "zod";
import type { AuditEntryDTO } from "@avtoservis/shared";
import { db } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler, pageMeta } from "../../lib/http";
import { parseQuery } from "../../middleware/validate";
import { isSuperAdmin } from "../../auth/middleware";
import { parseJsonObject } from "../../lib/params";

const router = Router();

const querySchema = z.object({
  source: z.enum(["debt", "expense", "inventory"]).optional().default("debt"),
  record_id: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

interface Row {
  id: number;
  record_id: number;
  action: string;
  admin_id: number | null;
  admin_username: string | null;
  metadata: string;
  created_at: string;
}

const TABLES = {
  debt: { table: "debt_audit_logs", column: "debt_id" },
  expense: { table: "expense_audit_logs", column: "expense_id" },
  inventory: { table: "inventory_audit_logs", column: "product_id" },
} as const;

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = parseQuery(querySchema, req);
    const source = parsed.source;
    if (!isSuperAdmin(req)) {
      if (source !== "debt") throw new ApiError(403, "Faqat super admin", "FORBIDDEN");
      if (!req.user!.permissions.includes("debts")) throw new ApiError(403, "Ruxsat yo'q", "FORBIDDEN");
    }

    const { table, column } = TABLES[source];
    const page = parsed.page ?? 1;
    const pageSize = parsed.pageSize ?? 30;
    const where = parsed.record_id ? `WHERE ${column} = ?` : "";
    const params = parsed.record_id ? [parsed.record_id] : [];

    const total =
      (await db.prepare(`SELECT count(*)::int AS count FROM ${table} ${where}`).get<{ count: number }>(...params))?.count ?? 0;
    const rows = await db
      .prepare(
        `SELECT id, ${column} AS record_id, action, admin_id, admin_username, metadata, created_at
           FROM ${table} ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      )
      .all<Row>(...params, pageSize, (page - 1) * pageSize);

    const items = rows.map((row) => ({
      id: row.id,
      source,
      recordId: row.record_id,
      action: row.action,
      adminId: row.admin_id,
      adminUsername: row.admin_username,
      metadata: parseJsonObject(row.metadata),
      createdAt: row.created_at,
    })) satisfies (AuditEntryDTO & { source: string; recordId: number })[];

    res.json({ items, pagination: pageMeta(page, pageSize, total) });
  }),
);

export default router;
