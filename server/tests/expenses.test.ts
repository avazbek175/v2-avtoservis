import { beforeEach, describe, expect, it } from "vitest";
import { api, beare, passKey, prepareAsSuperAdmin } from "./helpers";

async function createExpense(token: string, overrides: Record<string, unknown> = {}) {
  return beare(api().post("/api/admin/expenses"), token).send({
    title: "Moy yetkazib berish",
    category: "Materiallar",
    supplier: "Osiyo Moy",
    totalAmount: 1000000,
    currency: "UZS",
    ...overrides,
  });
}

describe("expenses ledger & voiding", () => {
  let token: string;

  beforeEach(async () => {
    token = await prepareAsSuperAdmin();
  });

  it("does not count voided payments towards the paid amount", async () => {
    const created = await createExpense(token);
    expect(created.status).toBe(201);
    expect(created.body.status).toBe("unpaid");
    const id = created.body.id as number;

    const first = await beare(api().post(`/api/admin/expenses/${id}/payments`), token).send({ amount: 400000 });
    expect(first.status).toBe(201);
    expect(first.body.paidAmount).toBe(400000);
    expect(first.body.status).toBe("partially_paid");

    const second = await beare(api().post(`/api/admin/expenses/${id}/payments`), token).send({ amount: 250000 });
    expect(second.status).toBe(201);
    expect(second.body.paidAmount).toBe(650000);

    const firstPaymentId = (second.body.payments as Array<{ id: number }>)[0].id;
    const voided = await beare(
      api().post(`/api/admin/expenses/${id}/payments/${firstPaymentId}/void`),
      token,
    ).send({ reason: "Xato kiritilgan" });
    expect(voided.status).toBe(200);
    expect(voided.body.paidAmount).toBe(250000);
    expect(voided.body.remainingAmount).toBe(750000);
    expect(voided.body.status).toBe("partially_paid");

    const payment = (voided.body.payments as Array<{ id: number; voidedAt: string | null; voidReason: string | null }>).find(
      (item) => item.id === firstPaymentId,
    );
    expect(payment?.voidedAt).toBeTruthy();
    expect(payment?.voidReason).toBe("Xato kiritilgan");

    const again = await beare(
      api().post(`/api/admin/expenses/${id}/payments/${firstPaymentId}/void`),
      token,
    ).send({});
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("PAYMENT_VOIDED");
  });

  it("keeps total consistent and prefers documented settlement state", async () => {
    const created = await createExpense(token);
    const id = created.body.id as number;

    await beare(api().post(`/api/admin/expenses/${id}/payments`), token).send({ amount: 300000 });

    const belowPaid = await beare(api().put(`/api/admin/expenses/${id}`), token).send({ totalAmount: 100000 });
    expect(belowPaid.status).toBe(400);
    expect(belowPaid.body.code).toBe("TOTAL_BELOW_PAID");

    const locked = await beare(api().put(`/api/admin/expenses/${id}`), token).send({ currency: "USD" });
    expect(locked.status).toBe(409);
    expect(locked.body.code).toBe("CURRENCY_LOCKED");

    const marked = await beare(api().post(`/api/admin/expenses/${id}/mark-paid`), token);
    expect(marked.status).toBe(200);
    expect(marked.body.status).toBe("paid");
    expect(marked.body.remainingAmount).toBe(0);
  });

  it("archives settled expenses only with the pass key and keeps stats separated by currency", async () => {
    const uzs = await createExpense(token);
    const uzsId = uzs.body.id as number;
    await beare(api().post(`/api/admin/expenses/${uzsId}/mark-paid`), token);

    const usd = await createExpense(token, { currency: "USD", totalAmount: 40, title: "USD xarajat" });
    expect(usd.status).toBe(201);

    const notSettled = await passKey(beare(api().delete(`/api/admin/expenses/${usd.body.id}`), token));
    expect(notSettled.status).toBe(409);
    expect(notSettled.body.code).toBe("EXPENSE_NOT_SETTLED");

    const archived = await passKey(beare(api().delete(`/api/admin/expenses/${uzsId}`), token));
    expect(archived.status).toBe(204);

    const stats = await beare(api().get("/api/admin/expenses/stats"), token);
    expect(stats.status).toBe(200);
    expect(stats.body.UZS.paid).toBe(0);
    expect(stats.body.UZS.count).toBe(0);
    expect(stats.body.USD.total).toBe(40);
    expect(stats.body.USD.paid).toBe(0);
    expect(stats.body.USD.count).toBe(1);
  });
});
