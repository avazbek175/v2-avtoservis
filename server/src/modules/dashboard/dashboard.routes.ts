import type { Currency, CurrencyTotals, DashboardDTO, InventoryStats } from "@avtoservis/shared";
import { db } from "../../db";
import { asyncHandler } from "../../lib/http";
import { isSuperAdmin } from "../../auth/middleware";
import { toWorklogDTO, type WorklogRow } from "../worklogs/worklogs.routes";

function emptyTotals(): CurrencyTotals {
  return {
    UZS: { total: 0, paid: 0, remaining: 0, count: 0 },
    USD: { total: 0, paid: 0, remaining: 0, count: 0 },
  };
}

export const dashboardHandler = asyncHandler(async (req, res) => {
  const superAdmin = isSuperAdmin(req);
  const canSeeDebts = superAdmin || req.user!.permissions.includes("debts");

  const [users, services, worklogs, pendingApplications, debtRows, expenseRows, inventoryCounts, inventoryValues, recent] =
    await Promise.all([
      db.prepare("SELECT count(*)::int AS count FROM users").get<{ count: number }>(),
      db.prepare("SELECT count(*)::int AS count FROM services WHERE is_active = TRUE").get<{ count: number }>(),
      db
        .prepare(
          `SELECT count(*)::int AS count FROM work_logs w WHERE (?::boolean OR w.master_id = ?)`,
        )
        .get<{ count: number }>(superAdmin, req.user!.id),
      db.prepare("SELECT count(*)::int AS count FROM master_applications WHERE status = 'pending'").get<{ count: number }>(),
      canSeeDebts
        ? db
            .prepare(
              `SELECT currency, coalesce(sum(debt_amount),0)::numeric AS total,
                      coalesce(sum(paid_amount),0)::numeric AS paid,
                      coalesce(sum(remaining_amount),0)::numeric AS remaining, count(*)::int AS count
                 FROM debts WHERE deleted_at IS NULL GROUP BY currency`,
            )
            .all<{ currency: Currency; total: number; paid: number; remaining: number; count: number }>()
        : Promise.resolve([]),
      superAdmin
        ? db
            .prepare(
              `SELECT currency, coalesce(sum(total_amount),0)::numeric AS total,
                      coalesce(sum(paid_amount),0)::numeric AS paid,
                      coalesce(sum(remaining_amount),0)::numeric AS remaining, count(*)::int AS count
                 FROM expenses WHERE deleted_at IS NULL GROUP BY currency`,
            )
            .all<{ currency: Currency; total: number; paid: number; remaining: number; count: number }>()
        : Promise.resolve([]),
      db
        .prepare(
          `SELECT count(*)::int AS products, count(*) FILTER (WHERE is_active)::int AS active,
                  count(*) FILTER (WHERE is_active AND current_quantity <= minimum_quantity)::int AS low_stock
             FROM inventory_products`,
        )
        .get<{ products: number; active: number; low_stock: number }>(),
      db
        .prepare(
          `SELECT currency, coalesce(sum(current_quantity * cost_price),0)::numeric AS value
             FROM inventory_products GROUP BY currency`,
        )
        .all<{ currency: Currency; value: number }>(),
      db
        .prepare(
          `SELECT w.*, u.full_name AS master_name FROM work_logs w
             LEFT JOIN users u ON u.id = w.master_id
            WHERE (?::boolean OR w.master_id = ?)
            ORDER BY w.created_at DESC, w.id DESC LIMIT 5`,
        )
        .all<WorklogRow>(superAdmin, req.user!.id),
    ]);

  const debt = emptyTotals();
  for (const row of debtRows) {
    if (row.currency === "UZS" || row.currency === "USD") {
      debt[row.currency] = {
        total: Number(row.total),
        paid: Number(row.paid),
        remaining: Number(row.remaining),
        count: Number(row.count),
      };
    }
  }

  const expense = {
    UZS: { total: 0, paid: 0, remaining: 0, count: 0 },
    USD: { total: 0, paid: 0, remaining: 0, count: 0 },
  };
  for (const row of expenseRows) {
    if (row.currency === "UZS" || row.currency === "USD") {
      expense[row.currency] = {
        total: Number(row.total),
        paid: Number(row.paid),
        remaining: Number(row.remaining),
        count: Number(row.count),
      };
    }
  }

  const inventory: InventoryStats = {
    products: inventoryCounts?.products ?? 0,
    activeProducts: inventoryCounts?.active ?? 0,
    lowStock: inventoryCounts?.low_stock ?? 0,
    valueByCurrency: { UZS: 0, USD: 0 },
  };
  for (const row of inventoryValues) {
    if (row.currency === "UZS" || row.currency === "USD") {
      inventory.valueByCurrency[row.currency] = Number(row.value);
    }
  }

  const result: DashboardDTO = {
    users: users?.count ?? 0,
    services: services?.count ?? 0,
    worklogs: worklogs?.count ?? 0,
    pendingApplications: pendingApplications?.count ?? 0,
    debt,
    expense,
    inventory,
    recentWorklogs: recent.map(toWorklogDTO),
  };
  res.json(result);
});
