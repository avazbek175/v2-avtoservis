import { beforeEach, describe, expect, it } from "vitest";
import { api, beare, passKey, prepareAsSuperAdmin } from "./helpers";

async function createDebt(token: string, overrides: Record<string, unknown> = {}) {
  return beare(api().post("/api/admin/debts"), token).send({
    customerName: "Ali Valiyev",
    phone: "+998901234567",
    service: "",
    description: "Tormoz ta'miri",
    debtAmount: 500000,
    currency: "UZS",
    ...overrides,
  });
}

describe("debts ledger", () => {
  let token: string;

  beforeEach(async () => {
    token = await prepareAsSuperAdmin();
  });

  it("tracks partial then full payments without mixing currencies", async () => {
    const created = await createDebt(token);
    expect(created.status).toBe(201);
    expect(created.body.status).toBe("unpaid");
    expect(created.body.remainingAmount).toBe(500000);
    const id = created.body.id as number;

    const partial = await beare(api().post(`/api/admin/debts/${id}/payments`), token).send({ amount: 200000 });
    expect(partial.status).toBe(201);
    expect(partial.body.paidAmount).toBe(200000);
    expect(partial.body.remainingAmount).toBe(300000);
    expect(partial.body.status).toBe("partially_paid");
    expect(partial.body.payments).toHaveLength(1);

    const usd = await createDebt(token, { currency: "USD", debtAmount: 100, customerName: "USD mijoz" });
    expect(usd.status).toBe(201);
    expect(usd.body.currency).toBe("USD");

    const stats = await beare(api().get("/api/admin/debts/stats"), token);
    expect(stats.status).toBe(200);
    expect(stats.body.UZS.total).toBe(500000);
    expect(stats.body.UZS.paid).toBe(200000);
    expect(stats.body.UZS.remaining).toBe(300000);
    expect(stats.body.USD.total).toBe(100);
    expect(stats.body.USD.paid).toBe(0);

    const paid = await beare(api().post(`/api/admin/debts/${id}/mark-paid`), token);
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe("paid");
    expect(paid.body.remainingAmount).toBe(0);
    expect(paid.body.payments).toHaveLength(2);
  });

  it("rejects overpayment and currency mismatch", async () => {
    const created = await createDebt(token);
    const id = created.body.id as number;

    const over = await beare(api().post(`/api/admin/debts/${id}/payments`), token).send({ amount: 600000 });
    expect(over.status).toBe(400);
    expect(over.body.code).toBe("OVERPAYMENT");

    const mismatch = await beare(api().post(`/api/admin/debts/${id}/payments`), token).send({
      amount: 100,
      currency: "USD",
    });
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.code).toBe("CURRENCY_MISMATCH");

    const detail = await beare(api().get(`/api/admin/debts/${id}`), token);
    expect(detail.body.paidAmount).toBe(0);
  });

  it("archives only settled debts and requires the pass key", async () => {
    const created = await createDebt(token);
    const id = created.body.id as number;

    const noKey = await beare(api().delete(`/api/admin/debts/${id}`), token);
    expect(noKey.status).toBe(403);
    expect(noKey.body.code).toBe("INVALID_PASS_KEY");

    const unsettled = await passKey(beare(api().delete(`/api/admin/debts/${id}`), token));
    expect(unsettled.status).toBe(409);
    expect(unsettled.body.code).toBe("DEBT_NOT_SETTLED");

    await beare(api().post(`/api/admin/debts/${id}/mark-paid`), token);

    const archived = await passKey(beare(api().delete(`/api/admin/debts/${id}`), token));
    expect(archived.status).toBe(204);

    const activeList = await beare(api().get("/api/admin/debts"), token);
    expect(activeList.body.items).toHaveLength(0);

    const archiveList = await beare(api().get("/api/admin/debts?archived=true"), token);
    expect(archiveList.body.items).toHaveLength(1);

    const detail = await beare(api().get(`/api/admin/debts/${id}`), token);
    expect(detail.body.deletedAt).toBeTruthy();
    expect(detail.body.status).toBe("paid");

    const actions = (detail.body.audit as Array<{ action: string }>).map((entry) => entry.action);
    expect(actions).toContain("created");
    expect(actions).toContain("marked_paid");
    expect(actions).toContain("archived");
  });

  it("blocks currency change after a payment and allows it before", async () => {
    const created = await createDebt(token);
    const id = created.body.id as number;

    const changed = await beare(api().put(`/api/admin/debts/${id}`), token).send({
      debtAmount: 50,
      currency: "USD",
    });
    expect(changed.status).toBe(200);
    expect(changed.body.currency).toBe("USD");
    expect(changed.body.debtAmount).toBe(50);

    await beare(api().post(`/api/admin/debts/${id}/payments`), token).send({ amount: 10 });

    const locked = await beare(api().put(`/api/admin/debts/${id}`), token).send({ currency: "UZS" });
    expect(locked.status).toBe(409);
    expect(locked.body.code).toBe("CURRENCY_LOCKED");
  });

  it("prevents purging a debt that has payment history", async () => {
    const created = await createDebt(token);
    const id = created.body.id as number;
    await beare(api().post(`/api/admin/debts/${id}/payments`), token).send({ amount: 1000 });

    const response = await passKey(beare(api().post(`/api/admin/debts/${id}/purge`), token));
    expect(response.status).toBe(409);
    expect(response.body.code).toBe("DEBT_HAS_PAYMENTS");
  });

  it("exports debts as CSV with a formula-injection guard", async () => {
    await createDebt(token, { customerName: "=cmd()" });
    const response = await beare(api().get("/api/admin/debts/export?format=csv"), token);
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.text).toContain("'=cmd()");
  });
});
