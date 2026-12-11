import { Router } from "express";
import { z } from "zod";
import type {
  AuditEntryDTO,
  Currency,
  ExpenseDetailDTO,
  ExpenseDTO,
  ExpensePaymentDTO,
  ExpenseStatus,
} from "@avtoservis/shared";
import { db, type DbApi } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler, pageMeta, sendCsv, toCsv } from "../../lib/http";
import { parseBody, parseQuery } from "../../middleware/validate";
import { idParam, parseJsonObject } from "../../lib/params";
import { assertPassKey } from "../../lib/passkey";
import { normalizeCurrency, parseMoney } from "../../lib/money";

const router = Router();

interface ExpenseRow {
  id: number;
  title: string;
  category: string;
  supplier: string;
  master_id: number | null;
  master_name: string | null;
  description: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  currency: Currency;
  status: ExpenseStatus;
  expense_date: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface PaymentRow {
  id: number;
  expense_id: number;
  amount: number;
  currency: Currency;
  note: string;
  created_by: number | null;
  created_by_username: string | null;
  created_at: string;
  voided_at: string | null;
  voided_by: number | null;
  void_reason: string | null;
}

interface AuditRow {
  id: number;
  expense_id: number;
  action: string;
  admin_id: number | null;
  admin_username: string | null;
  metadata: string;
  created_at: string;
}

const SELECT_EXPENSE = `
  SELECT e.id, e.title, e.category, e.supplier, e.master_id, u.full_name AS master_name,
         e.description, e.total_amount, e.paid_amount, e.remaining_amount, e.currency, e.status,
         e.expense_date, e.notes, e.created_at, e.updated_at, e.deleted_at
    FROM expenses e
    LEFT JOIN users u ON u.id = e.master_id`;

function toExpense(row: ExpenseRow): ExpenseDTO {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    supplier: row.supplier,
    masterId: row.master_id,
    masterName: row.master_name,
    description: row.description,
    totalAmount: Number(row.total_amount),
    paidAmount: Number(row.paid_amount),
    remainingAmount: Number(row.remaining_amount),
    currency: row.currency,
    status: row.status,
    expenseDate: row.expense_date,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function toPayment(row: PaymentRow): ExpensePaymentDTO {
  return {
    id: row.id,
    expenseId: row.expense_id,
    amount: Number(row.amount),
    currency: row.currency,
    note: row.note,
    createdBy: row.created_by,
    createdByUsername: row.created_by_username,
    createdAt: row.created_at,
    voidedAt: row.voided_at,
    voidedBy: row.voided_by,
    voidReason: row.void_reason,
  };
}

function toAudit(row: AuditRow): AuditEntryDTO {
  return {
    id: row.id,
    action: row.action,
    adminId: row.admin_id,
    adminUsername: row.admin_username,
    metadata: parseJsonObject(row.metadata),
    createdAt: row.created_at,
  };
}

const moneyField = z.union([z.number(), z.string().trim().max(40)]);
const dateField = z
  .union([z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")])
  .optional()
  .nullable();

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.string().trim().max(80).optional().default(""),
  supplier: z.string().trim().max(120).optional().default(""),
  masterId: z.coerce.number().int().positive().optional().nullable(),
  description: z.string().trim().max(2000).optional().default(""),
  totalAmount: moneyField,
  currency: z.enum(["UZS", "USD"]).optional(),
  expenseDate: dateField,
  notes: z.string().trim().max(2000).optional().default(""),
});

const updateSchema = createSchema.partial();

const paymentSchema = z.object({
  amount: moneyField,
  currency: z.enum(["UZS", "USD"]).optional(),
  note: z.string().trim().max(500).optional().default(""),
});

const voidSchema = z.object({
  reason: z.string().trim().max(500).optional().default(""),
});

const listQuery = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(["unpaid", "partially_paid", "paid"]).optional(),
  archived: z.enum(["true", "false", "all"]).optional().default("false"),
  category: z.string().trim().max(80).optional(),
  currency: z.enum(["UZS", "USD"]).optional(),
  master_id: z.coerce.number().int().positive().optional(),
  supplier: z.string().trim().max(120).optional(),
  date_from: z.string().trim().max(20).optional(),
  date_to: z.string().trim().max(20).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

type ListQuery = z.infer<typeof listQuery>;

function buildWhere(parsed: ListQuery): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (parsed.archived === "false") clauses.push("e.deleted_at IS NULL");
  else if (parsed.archived === "true") clauses.push("e.deleted_at IS NOT NULL");
  if (parsed.status) {
    clauses.push("e.status = ?");
    params.push(parsed.status);
  }
  if (parsed.currency) {
    clauses.push("e.currency = ?");
    params.push(parsed.currency);
  }
  if (parsed.category) {
    clauses.push("lower(e.category) = lower(?)");
    params.push(parsed.category);
  }
  if (parsed.supplier) {
    clauses.push("lower(e.supplier) LIKE lower(?)");
    params.push(`%${parsed.supplier}%`);
  }
  if (parsed.master_id) {
    clauses.push("e.master_id = ?");
    params.push(parsed.master_id);
  }
  if (parsed.q) {
    clauses.push("(lower(e.title) LIKE lower(?) OR lower(e.description) LIKE lower(?) OR lower(e.supplier) LIKE lower(?))");
    params.push(`%${parsed.q}%`, `%${parsed.q}%`, `%${parsed.q}%`);
  }
  if (parsed.date_from) {
    clauses.push("coalesce(e.expense_date, e.created_at) >= ?");
    params.push(parsed.date_from);
  }
  if (parsed.date_to) {
    clauses.push("coalesce(e.expense_date, e.created_at) <= ?");
    params.push(`${parsed.date_to} 23:59:59`);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", params };
}

async function insertAudit(
  tx: DbApi,
  expenseId: number,
  action: string,
  adminId: number | null,
  adminUsername: string | null,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await tx
    .prepare(
      `INSERT INTO expense_audit_logs (expense_id, action, admin_id, admin_username, metadata)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(expenseId, action, adminId, adminUsername, JSON.stringify(metadata));
}

async function recomputeExpense(tx: DbApi, expenseId: number): Promise<ExpenseRow> {
  const expense = await tx.prepare("SELECT * FROM expenses WHERE id = ? FOR UPDATE").get<ExpenseRow>(expenseId);
  if (!expense) throw new ApiError(404, "Xarajat topilmadi");
  const paid =
    (await tx
      .prepare(
        "SELECT coalesce(sum(amount),0)::numeric AS paid FROM expense_payments WHERE expense_id = ? AND voided_at IS NULL",
      )
      .get<{ paid: number }>(expenseId))?.paid ?? 0;
  const paidAmount = Number(paid);
  const status: ExpenseStatus =
    paidAmount <= 0 ? "unpaid" : paidAmount >= Number(expense.total_amount) ? "paid" : "partially_paid";
  return tx
    .prepare(
      `UPDATE expenses
          SET paid_amount = ?, status = ?, updated_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS')
        WHERE id = ?
        RETURNING id, title, category, supplier, master_id, NULL::text AS master_name, description,
                  total_amount, paid_amount, remaining_amount, currency, status, expense_date, notes,
                  created_at, updated_at, deleted_at`,
    )
    .one<ExpenseRow>(paidAmount, status, expenseId);
}

async function expenseDetail(id: number): Promise<ExpenseDetailDTO> {
  const row = await db.prepare(`${SELECT_EXPENSE} WHERE e.id = ?`).get<ExpenseRow>(id);
  if (!row) throw new ApiError(404, "Xarajat topilmadi");
  const [payments, audit] = await Promise.all([
    db
      .prepare(
        `SELECT p.*, u.username AS created_by_username
           FROM expense_payments p LEFT JOIN users u ON u.id = p.created_by
          WHERE p.expense_id = ? ORDER BY p.created_at ASC, p.id ASC`,
      )
      .all<PaymentRow>(id),
    db.prepare("SELECT * FROM expense_audit_logs WHERE expense_id = ? ORDER BY id DESC LIMIT 200").all<AuditRow>(id),
  ]);
  return { ...toExpense(row), payments: payments.map(toPayment), audit: audit.map(toAudit) };
}

router.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .prepare(
        `SELECT currency, coalesce(sum(total_amount),0)::numeric AS total,
                coalesce(sum(paid_amount),0)::numeric AS paid,
                coalesce(sum(remaining_amount),0)::numeric AS remaining,
                count(*)::int AS count
           FROM expenses WHERE deleted_at IS NULL GROUP BY currency`,
      )
      .all<{ currency: Currency; total: number; paid: number; remaining: number; count: number }>();
    const totals = {
      UZS: { total: 0, paid: 0, remaining: 0, count: 0 },
      USD: { total: 0, paid: 0, remaining: 0, count: 0 },
    };
    for (const row of rows) {
      if (row.currency === "UZS" || row.currency === "USD") {
        totals[row.currency] = {
          total: Number(row.total),
          paid: Number(row.paid),
          remaining: Number(row.remaining),
          count: Number(row.count),
        };
      }
    }
    res.json(totals);
  }),
);

router.get(
  "/export",
  asyncHandler(async (req, res) => {
    const parsed = parseQuery(listQuery.omit({ page: true, pageSize: true }), req);
    const { where, params } = buildWhere(parsed);
    const rows = await db.prepare(`${SELECT_EXPENSE} ${where} ORDER BY e.created_at DESC, e.id DESC`).all<ExpenseRow>(...params);
    const csv = toCsv(
      ["ID", "Nomi", "Kategoriya", "Yetkazib beruvchi", "Usta", "Valyuta", "Jami", "To'langan", "Qoldiq", "Holat", "Sana"],
      rows.map((e) => [
        e.id,
        e.title,
        e.category,
        e.supplier,
        e.master_name ?? "",
        e.currency,
        e.total_amount,
        e.paid_amount,
        e.remaining_amount,
        e.status,
        e.expense_date ?? e.created_at,
      ]),
    );
    sendCsv(res, `xarajatlar-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  }),
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = parseQuery(listQuery, req);
    const page = parsed.page ?? 1;
    const pageSize = parsed.pageSize ?? 25;
    const { where, params } = buildWhere(parsed);
    const total =
      (await db.prepare(`SELECT count(*)::int AS count FROM expenses e ${where}`).get<{ count: number }>(...params))?.count ?? 0;
    const rows = await db
      .prepare(`${SELECT_EXPENSE} ${where} ORDER BY e.created_at DESC, e.id DESC LIMIT ? OFFSET ?`)
      .all<ExpenseRow>(...params, pageSize, (page - 1) * pageSize);
    res.json({ items: rows.map(toExpense), pagination: pageMeta(page, pageSize, total) });
  }),
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req);
    const currency = normalizeCurrency(input.currency);
    const total = parseMoney(currency, input.totalAmount, { field: "Xarajat summasi", positive: true });
    if (input.masterId) {
      const master = await db.prepare("SELECT id FROM users WHERE id = ? AND is_active = TRUE").get(input.masterId);
      if (!master) throw new ApiError(400, "Usta topilmadi", "INVALID_MASTER");
    }
    const id = await db.transaction(async (tx) => {
      const inserted = await tx
        .prepare(
          `INSERT INTO expenses (title, category, supplier, master_id, description, total_amount, paid_amount,
                                 currency, status, expense_date, notes)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'unpaid', ?, ?) RETURNING id`,
        )
        .one<{ id: number }>(
          input.title,
          input.category,
          input.supplier,
          input.masterId ?? null,
          input.description,
          total,
          currency,
          input.expenseDate || null,
          input.notes,
        );
      await insertAudit(tx, inserted.id, "created", req.user!.id, req.user!.username, {
        title: input.title,
        totalAmount: total,
        currency,
      });
      return inserted.id;
    });
    res.status(201).json(await expenseDetail(id));
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    res.json(await expenseDetail(idParam(req)));
  }),
);

router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(updateSchema, req);
    await db.transaction(async (tx) => {
      const current = await tx.prepare("SELECT * FROM expenses WHERE id = ? FOR UPDATE").get<ExpenseRow>(id);
      if (!current) throw new ApiError(404, "Xarajat topilmadi");
      if (current.deleted_at) throw new ApiError(409, "Arxivlangan xarajatni tahrirlash mumkin emas", "EXPENSE_ARCHIVED");

      const currency = normalizeCurrency(input.currency ?? current.currency);
      if (currency !== current.currency) {
        const paymentCount =
          (await tx.prepare("SELECT count(*)::int AS count FROM expense_payments WHERE expense_id = ?").get<{ count: number }>(id))
            ?.count ?? 0;
        if (paymentCount > 0) throw new ApiError(409, "To'lov mavjud bo'lsa valyutani o'zgartirib bo'lmaydi", "CURRENCY_LOCKED");
      }
      const total =
        input.totalAmount === undefined
          ? Number(current.total_amount)
          : parseMoney(currency, input.totalAmount, { field: "Xarajat summasi", positive: true });
      if (total < Number(current.paid_amount)) {
        throw new ApiError(400, "Summa to'langan summadan kichik bo'lishi mumkin emas", "TOTAL_BELOW_PAID");
      }

      await tx
        .prepare(
          `UPDATE expenses SET title = ?, category = ?, supplier = ?, master_id = ?, description = ?, total_amount = ?,
                  currency = ?, expense_date = ?, notes = ?,
                  updated_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS')
            WHERE id = ?`,
        )
        .run(
          input.title ?? current.title,
          input.category ?? current.category,
          input.supplier ?? current.supplier,
          input.masterId === undefined ? current.master_id : input.masterId,
          input.description ?? current.description,
          total,
          currency,
          input.expenseDate === undefined ? current.expense_date : input.expenseDate || null,
          input.notes ?? current.notes,
          id,
        );
      await recomputeExpense(tx, id);
      await insertAudit(tx, id, "updated", req.user!.id, req.user!.username, { totalAmount: total, currency });
    });
    res.json(await expenseDetail(id));
  }),
);

router.post(
  "/:id/payments",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(paymentSchema, req);
    await db.transaction(async (tx) => {
      const expense = await tx.prepare("SELECT * FROM expenses WHERE id = ? FOR UPDATE").get<ExpenseRow>(id);
      if (!expense) throw new ApiError(404, "Xarajat topilmadi");
      if (expense.deleted_at) throw new ApiError(409, "Arxivlangan xarajatga to'lov kiritib bo'lmaydi", "EXPENSE_ARCHIVED");
      const currency = input.currency ? normalizeCurrency(input.currency) : expense.currency;
      if (currency !== expense.currency) {
        throw new ApiError(400, "To'lov valyutasi xarajat valyutasi bilan bir xil bo'lishi kerak", "CURRENCY_MISMATCH");
      }
      const amount = parseMoney(currency, input.amount, { field: "To'lov summasi", positive: true });
      const paid =
        (await tx
          .prepare(
            "SELECT coalesce(sum(amount),0)::numeric AS paid FROM expense_payments WHERE expense_id = ? AND voided_at IS NULL",
          )
          .get<{ paid: number }>(id))?.paid ?? 0;
      if (Number(paid) + amount > Number(expense.total_amount)) {
        throw new ApiError(400, "To'lov xarajat summasidan oshib ketadi", "OVERPAYMENT");
      }
      await tx
        .prepare(
          `INSERT INTO expense_payments (expense_id, amount, currency, note, created_by)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(id, amount, currency, input.note, req.user!.id);
      const updated = await recomputeExpense(tx, id);
      await insertAudit(tx, id, "payment_added", req.user!.id, req.user!.username, {
        amount,
        currency,
        status: updated.status,
      });
    });
    res.status(201).json(await expenseDetail(id));
  }),
);

router.post(
  "/:id/payments/:paymentId/void",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const paymentId = idParam(req, "paymentId");
    const input = parseBody(voidSchema, req);
    await db.transaction(async (tx) => {
      const expense = await tx.prepare("SELECT * FROM expenses WHERE id = ? FOR UPDATE").get<ExpenseRow>(id);
      if (!expense) throw new ApiError(404, "Xarajat topilmadi");
      const payment = await tx
        .prepare("SELECT * FROM expense_payments WHERE id = ? AND expense_id = ? FOR UPDATE")
        .get<PaymentRow>(paymentId, id);
      if (!payment) throw new ApiError(404, "To'lov topilmadi");
      if (payment.voided_at) throw new ApiError(409, "To'lov allaqachon bekor qilingan", "PAYMENT_VOIDED");

      await tx
        .prepare(
          `UPDATE expense_payments
              SET voided_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS'), voided_by = ?, void_reason = ?
            WHERE id = ?`,
        )
        .run(req.user!.id, input.reason || null, paymentId);
      await recomputeExpense(tx, id);
      await insertAudit(tx, id, "payment_voided", req.user!.id, req.user!.username, {
        paymentId,
        amount: Number(payment.amount),
        reason: input.reason,
      });
    });
    res.json(await expenseDetail(id));
  }),
);

router.post(
  "/:id/mark-paid",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    await db.transaction(async (tx) => {
      const expense = await tx.prepare("SELECT * FROM expenses WHERE id = ? FOR UPDATE").get<ExpenseRow>(id);
      if (!expense) throw new ApiError(404, "Xarajat topilmadi");
      if (expense.deleted_at) throw new ApiError(409, "Arxivlangan xarajat", "EXPENSE_ARCHIVED");
      const remaining = Number(expense.remaining_amount);
      if (remaining <= 0) throw new ApiError(400, "Xarajat allaqachon to'langan", "ALREADY_PAID");
      await tx
        .prepare(
          `INSERT INTO expense_payments (expense_id, amount, currency, note, created_by)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(id, remaining, expense.currency, "To'liq to'landi deb belgilandi", req.user!.id);
      await recomputeExpense(tx, id);
      await insertAudit(tx, id, "marked_paid", req.user!.id, req.user!.username, {
        amount: remaining,
        currency: expense.currency,
      });
    });
    res.json(await expenseDetail(id));
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    await assertPassKey(req);
    await db.transaction(async (tx) => {
      const expense = await tx.prepare("SELECT * FROM expenses WHERE id = ? FOR UPDATE").get<ExpenseRow>(id);
      if (!expense) throw new ApiError(404, "Xarajat topilmadi");
      if (expense.deleted_at) throw new ApiError(409, "Xarajat allaqachon arxivlangan", "ALREADY_ARCHIVED");
      if (Number(expense.remaining_amount) > 0) {
        throw new ApiError(409, "Faqat to'liq yopilgan xarajatni arxivlash mumkin", "EXPENSE_NOT_SETTLED");
      }
      await tx
        .prepare(
          `UPDATE expenses SET deleted_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS'), deleted_by = ?
            WHERE id = ?`,
        )
        .run(req.user!.id, id);
      await insertAudit(tx, id, "archived", req.user!.id, req.user!.username, {
        totalAmount: Number(expense.total_amount),
        currency: expense.currency,
      });
    });
    res.status(204).end();
  }),
);

export default router;
