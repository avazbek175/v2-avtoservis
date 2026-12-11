import { Router, type Request } from "express";
import ExcelJS from "exceljs";
import { z } from "zod";
import type {
  AuditEntryDTO,
  Currency,
  CurrencyTotals,
  DebtDetailDTO,
  DebtDTO,
  DebtPaymentDTO,
  DebtStatus,
} from "@avtoservis/shared";
import { db, type DbApi } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler, pageMeta, sendCsv, toCsv } from "../../lib/http";
import { parseBody, parseQuery } from "../../middleware/validate";
import { idParam, parseJsonObject } from "../../lib/params";
import { isSuperAdmin } from "../../auth/middleware";
import { assertPassKey } from "../../lib/passkey";
import { normalizeCurrency, parseMoney } from "../../lib/money";

const router = Router();

interface DebtRow {
  id: number;
  customer_name: string;
  phone: string;
  service: string;
  description: string;
  debt_amount: number;
  paid_amount: number;
  remaining_amount: number;
  currency: Currency;
  status: DebtStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface PaymentRow {
  id: number;
  debt_id: number;
  amount: number;
  currency: Currency;
  note: string;
  created_by: number | null;
  created_by_username: string | null;
  created_at: string;
}

interface AuditRow {
  id: number;
  debt_id: number;
  action: string;
  admin_id: number | null;
  admin_username: string | null;
  metadata: string;
  created_at: string;
}

function toDebt(row: DebtRow): DebtDTO {
  return {
    id: row.id,
    customerName: row.customer_name,
    phone: row.phone,
    service: row.service,
    description: row.description,
    debtAmount: Number(row.debt_amount),
    paidAmount: Number(row.paid_amount),
    remainingAmount: Number(row.remaining_amount),
    currency: row.currency,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function toPayment(row: PaymentRow): DebtPaymentDTO {
  return {
    id: row.id,
    debtId: row.debt_id,
    amount: Number(row.amount),
    currency: row.currency,
    note: row.note,
    createdBy: row.created_by,
    createdByUsername: row.created_by_username,
    createdAt: row.created_at,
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

const SELECT_DEBT = `
  SELECT id, customer_name, phone, service, description, debt_amount, paid_amount, remaining_amount,
         currency, status, created_at, updated_at, deleted_at
    FROM debts`;

const moneyField = z.union([z.number(), z.string().trim().max(40)]);
const currencyField = z.enum(["UZS", "USD"]).optional();

const createSchema = z.object({
  customerName: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(40).optional().default(""),
  service: z.string().trim().max(120).optional().default(""),
  description: z.string().trim().max(2000).optional().default(""),
  debtAmount: moneyField,
  currency: currencyField,
});

const updateSchema = createSchema.partial();

const paymentSchema = z.object({
  amount: moneyField,
  currency: currencyField,
  note: z.string().trim().max(500).optional().default(""),
});

const listQuery = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(["unpaid", "partially_paid", "paid"]).optional(),
  currency: z.enum(["UZS", "USD"]).optional(),
  archived: z.enum(["true", "false", "all"]).optional().default("false"),
  date_from: z.string().trim().max(20).optional(),
  date_to: z.string().trim().max(20).optional(),
  sort: z.enum(["created_at", "debt_amount", "paid_amount", "remaining_amount"]).optional().default("created_at"),
  order: z.enum(["asc", "desc"]).optional().default("desc"),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

const exportQuery = listQuery.omit({ page: true, pageSize: true }).extend({
  format: z.enum(["csv", "xlsx"]).optional().default("csv"),
});

type ListQuery = z.infer<typeof listQuery>;

function buildWhere(parsed: ListQuery): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (parsed.archived === "false") clauses.push("deleted_at IS NULL");
  else if (parsed.archived === "true") clauses.push("deleted_at IS NOT NULL");
  if (parsed.status) {
    clauses.push("status = ?");
    params.push(parsed.status);
  }
  if (parsed.currency) {
    clauses.push("currency = ?");
    params.push(parsed.currency);
  }
  if (parsed.q) {
    clauses.push("(lower(customer_name) LIKE lower(?) OR phone LIKE ? OR lower(service) LIKE lower(?))");
    params.push(`%${parsed.q}%`, `%${parsed.q}%`, `%${parsed.q}%`);
  }
  if (parsed.date_from) {
    clauses.push("created_at >= ?");
    params.push(parsed.date_from);
  }
  if (parsed.date_to) {
    clauses.push("created_at <= ?");
    params.push(`${parsed.date_to} 23:59:59`);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", params };
}

function orderBy(parsed: ListQuery): string {
  return `ORDER BY ${parsed.sort} ${parsed.order.toUpperCase()}, id DESC`;
}

async function resolveDebtService(input: string, current?: string): Promise<string> {
  const value = input.trim();
  if (!value) return "";
  if (current && value.toLowerCase() === current.toLowerCase()) return current;
  const row = await db
    .prepare("SELECT name FROM services WHERE lower(name) = lower(?) AND is_active = TRUE")
    .get<{ name: string }>(value);
  if (!row) throw new ApiError(400, `Xizmat katalogida faol "${value}" topilmadi`, "INVALID_SERVICE_TYPE");
  return row.name;
}

async function insertAudit(
  tx: DbApi,
  debtId: number,
  action: string,
  adminId: number | null,
  adminUsername: string | null,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await tx
    .prepare(
      `INSERT INTO debt_audit_logs (debt_id, action, admin_id, admin_username, metadata)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(debtId, action, adminId, adminUsername, JSON.stringify(metadata));
}

async function recomputeDebt(tx: DbApi, debtId: number): Promise<DebtRow> {
  const debt = await tx.prepare("SELECT * FROM debts WHERE id = ? FOR UPDATE").get<DebtRow>(debtId);
  if (!debt) throw new ApiError(404, "Qarz topilmadi");
  const paid =
    (await tx
      .prepare("SELECT coalesce(sum(amount),0)::numeric AS paid FROM debt_payments WHERE debt_id = ?")
      .get<{ paid: number }>(debtId))?.paid ?? 0;
  const paidAmount = Number(paid);
  const status: DebtStatus =
    paidAmount <= 0 ? "unpaid" : paidAmount >= Number(debt.debt_amount) ? "paid" : "partially_paid";
  return tx
    .prepare(
      `UPDATE debts
          SET paid_amount = ?, status = ?, updated_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS')
        WHERE id = ?
        RETURNING id, customer_name, phone, service, description, debt_amount, paid_amount, remaining_amount,
                  currency, status, created_at, updated_at, deleted_at`,
    )
    .one<DebtRow>(paidAmount, status, debtId);
}

async function debtDetail(id: number): Promise<DebtDetailDTO> {
  const debt = await db.prepare(`${SELECT_DEBT} WHERE id = ?`).get<DebtRow>(id);
  if (!debt) throw new ApiError(404, "Qarz topilmadi");
  const [payments, audit] = await Promise.all([
    db
      .prepare(
        `SELECT p.*, u.username AS created_by_username
           FROM debt_payments p
           LEFT JOIN users u ON u.id = p.created_by
          WHERE p.debt_id = ? ORDER BY p.created_at ASC, p.id ASC`,
      )
      .all<PaymentRow>(id),
    db.prepare("SELECT * FROM debt_audit_logs WHERE debt_id = ? ORDER BY id DESC LIMIT 200").all<AuditRow>(id),
  ]);
  return { ...toDebt(debt), payments: payments.map(toPayment), audit: audit.map(toAudit) };
}

router.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .prepare(
        `SELECT currency,
                coalesce(sum(debt_amount),0)::numeric AS total,
                coalesce(sum(paid_amount),0)::numeric AS paid,
                coalesce(sum(remaining_amount),0)::numeric AS remaining,
                count(*)::int AS count
           FROM debts WHERE deleted_at IS NULL
          GROUP BY currency`,
      )
      .all<{ currency: Currency; total: number; paid: number; remaining: number; count: number }>();
    const totals: CurrencyTotals = {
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
    const parsed = parseQuery(exportQuery, req);
    const { where, params } = buildWhere(parsed);
    const debts = await db
      .prepare(`${SELECT_DEBT} ${where} ${orderBy(parsed)}`)
      .all<DebtRow>(...params);

    if (parsed.format === "csv") {
      const csv = toCsv(
        ["ID", "Mijoz", "Telefon", "Xizmat", "Valyuta", "Qarz", "To'langan", "Qoldiq", "Holat", "Sana"],
        debts.map((d) => [
          d.id,
          d.customer_name,
          d.phone,
          d.service,
          d.currency,
          d.debt_amount,
          d.paid_amount,
          d.remaining_amount,
          d.status,
          d.created_at,
        ]),
      );
      sendCsv(res, `qarzlar-${new Date().toISOString().slice(0, 10)}.csv`, csv);
      return;
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Qarzlar");
    sheet.columns = [
      { header: "ID", key: "id", width: 8 },
      { header: "Mijoz", key: "customer", width: 26 },
      { header: "Telefon", key: "phone", width: 18 },
      { header: "Xizmat", key: "service", width: 22 },
      { header: "Valyuta", key: "currency", width: 10 },
      { header: "Qarz", key: "debt", width: 16 },
      { header: "To'langan", key: "paid", width: 16 },
      { header: "Qoldiq", key: "remaining", width: 16 },
      { header: "Holat", key: "status", width: 16 },
      { header: "Sana", key: "created", width: 20 },
    ];
    for (const d of debts) {
      sheet.addRow({
        id: d.id,
        customer: safeCell(d.customer_name),
        phone: safeCell(d.phone),
        service: safeCell(d.service),
        currency: d.currency,
        debt: Number(d.debt_amount),
        paid: Number(d.paid_amount),
        remaining: Number(d.remaining_amount),
        status: d.status,
        created: d.created_at,
      });
    }

    if (debts.length) {
      const ids = debts.map((d) => d.id);
      const placeholders = ids.map(() => "?").join(",");
      const payments = await db
        .prepare(
          `SELECT p.*, u.username AS created_by_username FROM debt_payments p
             LEFT JOIN users u ON u.id = p.created_by
            WHERE p.debt_id IN (${placeholders}) ORDER BY p.debt_id, p.id`,
        )
        .all<PaymentRow>(...ids);
      const paymentSheet = workbook.addWorksheet("To'lovlar");
      paymentSheet.columns = [
        { header: "Qarz ID", key: "debtId", width: 10 },
        { header: "Summa", key: "amount", width: 16 },
        { header: "Valyuta", key: "currency", width: 10 },
        { header: "Izoh", key: "note", width: 30 },
        { header: "Kim", key: "by", width: 18 },
        { header: "Sana", key: "created", width: 20 },
      ];
      for (const p of payments) {
        paymentSheet.addRow({
          debtId: p.debt_id,
          amount: Number(p.amount),
          currency: p.currency,
          note: safeCell(p.note),
          by: safeCell(p.created_by_username ?? ""),
          created: p.created_at,
        });
      }

      const audit = await db
        .prepare(`SELECT * FROM debt_audit_logs WHERE debt_id IN (${placeholders}) ORDER BY debt_id, id`)
        .all<AuditRow>(...ids);
      const auditSheet = workbook.addWorksheet("Audit");
      auditSheet.columns = [
        { header: "Qarz ID", key: "debtId", width: 10 },
        { header: "Amal", key: "action", width: 18 },
        { header: "Admin", key: "admin", width: 18 },
        { header: "Meta", key: "metadata", width: 50 },
        { header: "Sana", key: "created", width: 20 },
      ];
      for (const a of audit) {
        auditSheet.addRow({
          debtId: a.debt_id,
          action: a.action,
          admin: safeCell(a.admin_username ?? ""),
          metadata: safeCell(a.metadata),
          created: a.created_at,
        });
      }
    }

    for (const sheetToStyle of workbook.worksheets) {
      sheetToStyle.getRow(1).font = { bold: true };
    }

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="qarzlar-${new Date().toISOString().slice(0, 10)}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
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
      (await db.prepare(`SELECT count(*)::int AS count FROM debts ${where}`).get<{ count: number }>(...params))?.count ?? 0;
    const rows = await db
      .prepare(`${SELECT_DEBT} ${where} ${orderBy(parsed)} LIMIT ? OFFSET ?`)
      .all<DebtRow>(...params, pageSize, (page - 1) * pageSize);
    res.json({ items: rows.map(toDebt), pagination: pageMeta(page, pageSize, total) });
  }),
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req);
    if (!isSuperAdmin(req) && !req.user!.permissions.includes("debts")) {
      throw new ApiError(403, "Bu modulga ruxsatingiz yo'q", "FORBIDDEN");
    }
    const currency = normalizeCurrency(input.currency);
    const amount = parseMoney(currency, input.debtAmount, { field: "Qarz summasi", positive: true });
    const service = await resolveDebtService(input.service);

    const id = await db.transaction(async (tx) => {
      const inserted = await tx
        .prepare(
          `INSERT INTO debts (customer_name, phone, service, description, debt_amount, paid_amount, currency, status)
           VALUES (?, ?, ?, ?, ?, 0, ?, 'unpaid') RETURNING id`,
        )
        .one<{ id: number }>(input.customerName, input.phone, service, input.description, amount, currency);
      await insertAudit(tx, inserted.id, "created", req.user!.id, req.user!.username, {
        customerName: input.customerName,
        debtAmount: amount,
        currency,
      });
      return inserted.id;
    });
    res.status(201).json(await debtDetail(id));
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    res.json(await debtDetail(id));
  }),
);

router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(updateSchema, req);

    await db.transaction(async (tx) => {
      const current = await tx.prepare("SELECT * FROM debts WHERE id = ? FOR UPDATE").get<DebtRow>(id);
      if (!current) throw new ApiError(404, "Qarz topilmadi");
      if (current.deleted_at) throw new ApiError(409, "Arxivlangan qarzni tahrirlash mumkin emas", "DEBT_ARCHIVED");

      const nextCurrency = normalizeCurrency(input.currency ?? current.currency);
      const currencyChanged = nextCurrency !== current.currency;
      if (currencyChanged) {
        const paymentCount =
          (await tx.prepare("SELECT count(*)::int AS count FROM debt_payments WHERE debt_id = ?").get<{ count: number }>(id))
            ?.count ?? 0;
        if (paymentCount > 0) {
          throw new ApiError(409, "To'lov mavjud bo'lsa valyutani o'zgartirib bo'lmaydi", "CURRENCY_LOCKED");
        }
      }

      const nextAmount =
        input.debtAmount === undefined
          ? Number(current.debt_amount)
          : parseMoney(nextCurrency, input.debtAmount, { field: "Qarz summasi", positive: true });
      if (nextAmount < Number(current.paid_amount)) {
        throw new ApiError(400, "Qarz summasi to'langan summadan kichik bo'lishi mumkin emas", "DEBT_BELOW_PAID");
      }

      const service =
        input.service === undefined ? current.service : await resolveDebtService(input.service, current.service);

      await tx
        .prepare(
          `UPDATE debts SET customer_name = ?, phone = ?, service = ?, description = ?, debt_amount = ?, currency = ?,
                  updated_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS')
            WHERE id = ?`,
        )
        .run(
          input.customerName ?? current.customer_name,
          input.phone ?? current.phone,
          service,
          input.description ?? current.description,
          nextAmount,
          nextCurrency,
          id,
        );
      await recomputeDebt(tx, id);
      await insertAudit(tx, id, "updated", req.user!.id, req.user!.username, { debtAmount: nextAmount, currency: nextCurrency });
    });

    res.json(await debtDetail(id));
  }),
);

router.post(
  "/:id/payments",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(paymentSchema, req);

    await db.transaction(async (tx) => {
      const debt = await tx.prepare("SELECT * FROM debts WHERE id = ? FOR UPDATE").get<DebtRow>(id);
      if (!debt) throw new ApiError(404, "Qarz topilmadi");
      if (debt.deleted_at) throw new ApiError(409, "Arxivlangan qarzga to'lov kiritib bo'lmaydi", "DEBT_ARCHIVED");
      const currency = input.currency ? normalizeCurrency(input.currency) : debt.currency;
      if (currency !== debt.currency) {
        throw new ApiError(400, "To'lov valyutasi qarz valyutasi bilan bir xil bo'lishi kerak", "CURRENCY_MISMATCH");
      }
      const amount = parseMoney(currency, input.amount, { field: "To'lov summasi", positive: true });
      const alreadyPaid =
        (await tx
          .prepare("SELECT coalesce(sum(amount),0)::numeric AS paid FROM debt_payments WHERE debt_id = ?")
          .get<{ paid: number }>(id))?.paid ?? 0;
      if (Number(alreadyPaid) + amount > Number(debt.debt_amount)) {
        throw new ApiError(400, "To'lov qarz summasidan oshib ketadi", "OVERPAYMENT");
      }
      await tx
        .prepare(
          `INSERT INTO debt_payments (debt_id, amount, currency, note, created_by)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(id, amount, currency, input.note, req.user!.id);
      const updated = await recomputeDebt(tx, id);
      await insertAudit(tx, id, "payment_added", req.user!.id, req.user!.username, {
        amount,
        currency,
        status: updated.status,
      });
    });

    res.status(201).json(await debtDetail(id));
  }),
);

router.post(
  "/:id/mark-paid",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    await db.transaction(async (tx) => {
      const debt = await tx.prepare("SELECT * FROM debts WHERE id = ? FOR UPDATE").get<DebtRow>(id);
      if (!debt) throw new ApiError(404, "Qarz topilmadi");
      if (debt.deleted_at) throw new ApiError(409, "Arxivlangan qarzni belgilash mumkin emas", "DEBT_ARCHIVED");
      const remaining = Number(debt.remaining_amount);
      if (remaining <= 0) throw new ApiError(400, "Qarz allaqachon to'langan", "ALREADY_PAID");
      await tx
        .prepare(
          `INSERT INTO debt_payments (debt_id, amount, currency, note, created_by)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(id, remaining, debt.currency, "To'liq to'landi deb belgilandi", req.user!.id);
      await recomputeDebt(tx, id);
      await insertAudit(tx, id, "marked_paid", req.user!.id, req.user!.username, {
        amount: remaining,
        currency: debt.currency,
      });
    });
    res.json(await debtDetail(id));
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    await assertPassKey(req);
    await db.transaction(async (tx) => {
      const debt = await tx.prepare("SELECT * FROM debts WHERE id = ? FOR UPDATE").get<DebtRow>(id);
      if (!debt) throw new ApiError(404, "Qarz topilmadi");
      if (debt.deleted_at) throw new ApiError(409, "Qarz allaqachon arxivlangan", "ALREADY_ARCHIVED");
      if (Number(debt.remaining_amount) > 0) {
        throw new ApiError(409, "Faqat to'liq yopilgan qarzni arxivlash mumkin", "DEBT_NOT_SETTLED");
      }
      await tx
        .prepare(
          `UPDATE debts SET deleted_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS'), deleted_by = ?
            WHERE id = ?`,
        )
        .run(req.user!.id, id);
      await insertAudit(tx, id, "archived", req.user!.id, req.user!.username, {
        debtAmount: Number(debt.debt_amount),
        currency: debt.currency,
      });
    });
    res.status(204).end();
  }),
);

router.post(
  "/:id/purge",
  asyncHandler(async (req, res) => {
    if (!isSuperAdmin(req)) throw new ApiError(403, "Faqat super admin", "FORBIDDEN");
    const id = idParam(req);
    await assertPassKey(req);
    await db.transaction(async (tx) => {
      const debt = await tx.prepare("SELECT * FROM debts WHERE id = ? FOR UPDATE").get<DebtRow>(id);
      if (!debt) throw new ApiError(404, "Qarz topilmadi");
      const payments =
        (await tx.prepare("SELECT count(*)::int AS count FROM debt_payments WHERE debt_id = ?").get<{ count: number }>(id))
          ?.count ?? 0;
      if (payments > 0) {
        throw new ApiError(409, "To'lov tarixi mavjud qarzni butunlay o'chirib bo'lmaydi", "DEBT_HAS_PAYMENTS");
      }
      await insertAudit(tx, id, "purged", req.user!.id, req.user!.username, {
        customerName: debt.customer_name,
        phone: debt.phone,
        service: debt.service,
        debtAmount: Number(debt.debt_amount),
        currency: debt.currency,
      });
      await tx.prepare("DELETE FROM debts WHERE id = ?").run(id);
    });
    res.status(204).end();
  }),
);

function safeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export default router;
