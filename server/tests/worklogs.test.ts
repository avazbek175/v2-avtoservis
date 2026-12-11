import { beforeEach, describe, expect, it } from "vitest";
import { api, beare, createMaster, login, prepareAsSuperAdmin, resetDatabase } from "./helpers";

async function createProduct(token: string, initialQuantity = 10): Promise<number> {
  const response = await beare(api().post("/api/admin/inventory/products"), token).send({
    name: "Shell Helix 5W-40",
    type: "oil",
    brand: "Shell",
    viscosity: "5W-40",
    unit: "liter",
    initialQuantity,
    minimumQuantity: 1,
    costPrice: 60000,
    currency: "UZS",
  });
  expect(response.status).toBe(201);
  return response.body.id as number;
}

async function stockOf(token: string, productId: number): Promise<number> {
  const response = await beare(api().get(`/api/admin/inventory/products/${productId}`), token);
  return response.body.product.currentQuantity as number;
}

async function createWorklog(token: string, productId: number, overrides: Record<string, unknown> = {}) {
  return beare(api().post("/api/admin/worklogs"), token).send({
    title: "Moy almashtirish",
    serviceType: "Diagnostika",
    price: 150000,
    currency: "UZS",
    status: "Tugallangan",
    materials: [{ productId, quantity: 2 }],
    ...overrides,
  });
}

describe("worklogs & material consumption", () => {
  let token: string;

  beforeEach(async () => {
    token = await prepareAsSuperAdmin();
  });

  it("consumes materials in the same transaction and restores them on delete", async () => {
    const productId = await createProduct(token);

    const created = await createWorklog(token, productId);
    expect(created.status).toBe(201);
    expect(created.body.materials).toHaveLength(1);
    expect(created.body.materials[0].productId).toBe(productId);
    expect(created.body.materials[0].quantity).toBe(2);
    expect(await stockOf(token, productId)).toBe(8);

    const worklogId = created.body.id as number;

    const updated = await beare(api().put(`/api/admin/worklogs/${worklogId}`), token).send({
      materials: [{ productId, quantity: 3 }],
    });
    expect(updated.status).toBe(200);
    expect(updated.body.materials).toHaveLength(1);
    expect(updated.body.materials[0].quantity).toBe(3);
    expect(await stockOf(token, productId)).toBe(7);

    const deleted = await beare(api().delete(`/api/admin/worklogs/${worklogId}`), token);
    expect(deleted.status).toBe(204);
    expect(await stockOf(token, productId)).toBe(10);
  });

  it("rolls back the whole material replacement when stock is insufficient", async () => {
    const productId = await createProduct(token);
    const created = await createWorklog(token, productId);
    const worklogId = created.body.id as number;

    const failed = await beare(api().put(`/api/admin/worklogs/${worklogId}`), token).send({
      materials: [{ productId, quantity: 999 }],
    });
    expect(failed.status).toBe(409);
    expect(failed.body.code).toBe("INSUFFICIENT_STOCK");

    expect(await stockOf(token, productId)).toBe(8);
    const detail = await beare(api().get(`/api/admin/worklogs/${worklogId}`), token);
    expect(detail.body.materials).toHaveLength(1);
    expect(detail.body.materials[0].quantity).toBe(2);
  });

  it("scopes masters to their own worklogs and forbids material edits", async () => {
    const productId = await createProduct(token);
    const master = await createMaster("master1", ["worklogs"]);
    const masterToken = await login(master.username, master.password);

    const forbidden = await beare(api().post("/api/admin/worklogs"), masterToken).send({
      title: "Material bilan",
      serviceType: "Diagnostika",
      materials: [{ productId, quantity: 1 }],
    });
    expect(forbidden.status).toBe(403);

    const own = await beare(api().post("/api/admin/worklogs"), masterToken).send({
      title: "Usta ishi",
      serviceType: "Diagnostika",
      price: 50000,
      currency: "UZS",
    });
    expect(own.status).toBe(201);
    expect(own.body.masterId).toBe(master.id);

    const adminOwn = await createWorklog(token, productId, { title: "Admin ishi" });
    expect(adminOwn.status).toBe(201);

    const masterList = await beare(api().get("/api/admin/worklogs"), masterToken);
    expect(masterList.status).toBe(200);
    expect((masterList.body.items as Array<{ masterId: number }>).every((item) => item.masterId === master.id)).toBe(
      true,
    );

    const peek = await beare(api().get(`/api/admin/worklogs/${adminOwn.body.id}`), masterToken);
    expect(peek.status).toBe(403);
  });

  it("reports earnings per currency without mixing", async () => {
    const productId = await createProduct(token);
    await createWorklog(token, productId, { price: 150000, currency: "UZS" });
    await createWorklog(token, productId, { price: 100, currency: "USD", title: "USD ish" });

    const stats = await beare(api().get("/api/admin/worklogs/stats"), token);
    expect(stats.status).toBe(200);
    expect(stats.body.UZS.earnings).toBe(150000);
    expect(stats.body.UZS.count).toBe(1);
    expect(stats.body.USD.earnings).toBe(100);
    expect(stats.body.USD.count).toBe(1);
  });

  it("rejects a service type that is not in the live catalog", async () => {
    const response = await beare(api().post("/api/admin/worklogs"), token).send({
      title: "Noma'lum xizmat",
      serviceType: "Kosmik ta'mirlash",
    });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_SERVICE_TYPE");
  });

  it("hides the public gallery until enabled, then shows completed public worklogs", async () => {
    const hidden = await api().get("/api/public/worklogs");
    expect(hidden.status).toBe(200);
    expect(hidden.body.items).toHaveLength(0);

    await beare(api().put("/api/admin/settings/worklog"), token).send({ value: { public_show: true } });

    const productId = await createProduct(token);
    const created = await createWorklog(token, productId, {
      title: "Ommaviy ish",
      isPublic: true,
      status: "Tugallangan",
    });
    expect(created.status).toBe(201);

    const shown = await api().get("/api/public/worklogs");
    expect(shown.status).toBe(200);
    expect((shown.body.items as Array<{ title: string }>).some((item) => item.title === "Ommaviy ish")).toBe(true);
  });

  it("lets a master with a settings scope read settings but not the private worklog settings", async () => {
    await resetDatabase();
    const master = await createMaster("setter", ["settings"]);
    const masterToken = await login(master.username, master.password);

    const settings = await beare(api().get("/api/admin/settings"), masterToken);
    expect(settings.status).toBe(200);
    expect(settings.body.site.name).toBeDefined();
    expect(settings.body.worklog.public_show).toBe(false);

    const privateSetting = await beare(api().get("/api/admin/settings/worklog"), masterToken);
    expect(privateSetting.status).toBe(403);
  });
});
