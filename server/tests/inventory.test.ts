import { beforeEach, describe, expect, it } from "vitest";
import { api, beare, prepareAsSuperAdmin } from "./helpers";

async function createOil(token: string, overrides: Record<string, unknown> = {}) {
  const response = await beare(api().post("/api/admin/inventory/products"), token).send({
    name: "Mobil 5W-30",
    type: "oil",
    brand: "Mobil",
    viscosity: "5W-30",
    unit: "liter",
    initialQuantity: 10,
    minimumQuantity: 2,
    costPrice: 50000,
    markupAmount: 10000,
    currency: "UZS",
    ...overrides,
  });
  return response;
}

describe("inventory ledger", () => {
  let token: string;

  beforeEach(async () => {
    token = await prepareAsSuperAdmin();
  });

  it("keeps stock changes and ledger entries in sync across stock-in/consume/adjust", async () => {
    const created = await createOil(token);
    expect(created.status).toBe(201);
    expect(created.body.currentQuantity).toBe(10);
    expect(created.body.salePrice).toBe(60000);
    const id = created.body.id as number;

    const stocked = await beare(api().post(`/api/admin/inventory/products/${id}/stock-in`), token).send({
      quantity: 5,
      unitCost: 52000,
      supplier: "Osiyo Moy",
      note: "Yangi partiya",
    });
    expect(stocked.status).toBe(200);
    expect(stocked.body.product.currentQuantity).toBe(15);
    expect(stocked.body.product.costPrice).toBe(52000);

    const consumed = await beare(api().post(`/api/admin/inventory/products/${id}/consume`), token).send({
      quantity: 3,
      note: "Diagnostika",
    });
    expect(consumed.status).toBe(200);
    expect(consumed.body.product.currentQuantity).toBe(12);

    const adjusted = await beare(api().post(`/api/admin/inventory/products/${id}/adjust`), token).send({
      currentQuantity: 4,
      reason: "Inventarizatsiya",
    });
    expect(adjusted.status).toBe(200);
    expect(adjusted.body.product.currentQuantity).toBe(4);

    const movements = adjusted.body.movements as Array<{
      movementType: string;
      quantity: number;
      beforeQuantity: number;
      afterQuantity: number;
    }>;
    expect(movements.map((m) => m.movementType)).toEqual(["adjustment", "consumption", "purchase", "purchase"]);

    const newest = movements[0];
    expect(newest.beforeQuantity).toBe(12);
    expect(newest.afterQuantity).toBe(4);
    expect(newest.quantity).toBe(-8);

    const purchase = movements[2];
    expect(purchase.beforeQuantity).toBe(10);
    expect(purchase.afterQuantity).toBe(15);
  });

  it("refuses to consume more than available", async () => {
    const created = await createOil(token);
    const id = created.body.id as number;

    const response = await beare(api().post(`/api/admin/inventory/products/${id}/consume`), token).send({
      quantity: 100,
    });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe("INSUFFICIENT_STOCK");

    const detail = await beare(api().get(`/api/admin/inventory/products/${id}`), token);
    expect(detail.body.product.currentQuantity).toBe(10);
  });

  it("blocks direct quantity edits and deleting a product with stock", async () => {
    const created = await createOil(token);
    const id = created.body.id as number;

    const direct = await beare(api().patch(`/api/admin/inventory/products/${id}`), token).send({ currentQuantity: 99 });
    expect(direct.status).toBe(400);
    expect(direct.body.code).toBe("STOCK_EDIT_FORBIDDEN");

    const withStock = await beare(api().delete(`/api/admin/inventory/products/${id}`), token);
    expect(withStock.status).toBe(409);
    expect(withStock.body.code).toBe("PRODUCT_HAS_STOCK");
  });

  it("preserves movement snapshots after a zero-stock product is deleted", async () => {
    const created = await createOil(token, { initialQuantity: 1, minimumQuantity: 0 });
    const id = created.body.id as number;

    await beare(api().post(`/api/admin/inventory/products/${id}/adjust`), token).send({
      currentQuantity: 0,
      reason: "Nolga tushirish",
    });

    const deleted = await beare(api().delete(`/api/admin/inventory/products/${id}`), token);
    expect(deleted.status).toBe(204);

    const gone = await beare(api().get(`/api/admin/inventory/products/${id}`), token);
    expect(gone.status).toBe(404);

    const movements = await beare(api().get("/api/admin/inventory/movements?pageSize=50"), token);
    expect(movements.status).toBe(200);
    const snapshot = (movements.body.items as Array<{ productName: string; productId: number | null }>).filter(
      (item) => item.productName === "Mobil 5W-30",
    );
    expect(snapshot.length).toBeGreaterThan(0);
    expect(snapshot.every((item) => item.productId === null)).toBe(true);
  });

  it("supports parts, low stock filter and currency-safe stats", async () => {
    const part = await beare(api().post("/api/admin/inventory/products"), token).send({
      name: "Tormoz kolodkasi",
      type: "part",
      unit: "set",
      initialQuantity: 2,
      minimumQuantity: 5,
      costPrice: 25,
      markupAmount: 5,
      currency: "USD",
      articul: "BP-123",
      compatibleCar: "Cobalt",
    });
    expect(part.status).toBe(201);
    expect(part.body.type).toBe("part");
    expect(part.body.unit).toBe("set");

    const low = await beare(api().get("/api/admin/inventory/low-stock"), token);
    expect(low.status).toBe(200);
    expect((low.body as Array<{ name: string }>).some((item) => item.name === "Tormoz kolodkasi")).toBe(true);

    const stats = await beare(api().get("/api/admin/inventory/stats"), token);
    expect(stats.status).toBe(200);
    expect(stats.body.valueByCurrency.USD).toBe(50);
    expect(stats.body.valueByCurrency.UZS).toBe(0);
  });
});
