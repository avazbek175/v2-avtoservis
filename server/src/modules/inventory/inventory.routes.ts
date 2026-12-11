import { Router } from "express";
import { z } from "zod";
import type {
  AuditEntryDTO,
  Currency,
  InventoryMovementDTO,
  InventoryProductDTO,
  InventoryStats,
  ProductType,
  ProductUnit,
} from "@avtoservis/shared";
import { db, type DbApi } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler, pageMeta, sendCsv, toCsv } from "../../lib/http";
import { parseBody, parseQuery } from "../../middleware/validate";
import { idParam, parseJsonObject } from "../../lib/params";
import { normalizeCurrency, parseMoney, parseQuantity } from "../../lib/money";
import { insertMovement, roundQuantity, type ProductRow } from "../../lib/inventory-ledger";

const router = Router();
const MAX_BULK_PRODUCTS = 20;

const productTypes = ["oil", "filter", "part"] as const;
const productUnits = ["liter", "piece", "set", "pair", "other"] as const;

const createSchema = z.object({
  name: z.string().trim().min(1).max(160),
  type: z.enum(productTypes),
  brand: z.string().trim().max(120).optional().default(""),
  viscosity: z.string().trim().max(40).optional().nullable(),
  unit: z.enum(productUnits).optional(),
  packageSize: z.string().trim().max(60).optional().default(""),
  initialQuantity: z.union([z.number(), z.string().trim().max(20)]).optional().default(0),
  currentQuantity: z.union([z.number(), z.string().trim().max(20)]).optional(),
  minimumQuantity: z.union([z.number(), z.string().trim().max(20)]).optional().default(0),
  costPrice: z.union([z.number(), z.string().trim().max(40)]).optional().default(0),
  markupAmount: z.union([z.number(), z.string().trim().max(40)]).optional().default(0),
  currency: z.enum(["UZS", "USD"]).optional(),
  articul: z.string().trim().max(120).optional().nullable(),
  compatibleCar: z.string().trim().max(300).optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

const updateSchema = createSchema.omit({ initialQuantity: true, currentQuantity: true }).partial();

const stockInSchema = z.object({
  quantity: z.union([z.number(), z.string().trim().max(20)]),
  unitCost: z.union([z.number(), z.string().trim().max(40)]).optional(),
  note: z.string().trim().max(500).optional().default(""),
  supplier: z.string().trim().max(160).optional().default(""),
});

const consumeSchema = z.object({
  quantity: z.union([z.number(), z.string().trim().max(20)]),
  note: z.string().trim().max(500).optional().default(""),
  worklogId: z.coerce.number().int().positive().optional(),
});

const adjustSchema = z.object({
  reason: z.string().trim().min(1, "Sabab kiritilishi shart").max(500),
  currentQuantity: z.union([z.number(), z.string().trim().max(20)]).optional(),
  quantity: z.union([z.number(), z.string().trim().max(20)]).optional(),
});

const listQuery = z.object({
  q: z.string().trim().max(160).optional(),
  type: z.enum(productTypes).optional(),
  active: z.enum(["true", "false", "all"]).optional().default("true"),
  low_stock: z.enum(["true", "false"]).optional(),
  currency: z.enum(["UZS", "USD"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

const movementQuery = z.object({
  product_id: z.coerce.number().int().positive().optional(),
  movement_type: z.enum(["purchase", "consumption", "adjustment"]).optional(),
  date_from: z.string().trim().max(20).optional(),
  date_to: z.string().trim().max(20).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

const auditQuery = z.object({
  product_id: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

interface AuditRow {
  id: number;
  product_id: number;
  action: string;
  admin_id: number | null;
  admin_username: string | null;
  metadata: string;
  created_at: string;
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

export function toProduct(row: ProductRow): InventoryProductDTO {
  const cost = Number(row.cost_price);
  const markup = Number(row.markup_amount);
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    brand: row.brand ?? "",
    viscosity: row.viscosity,
    unit: row.unit,
    packageSize: row.package_size ?? "",
    currentQuantity: Number(row.current_quantity),
    minimumQuantity: Number(row.minimum_quantity),
    costPrice: cost,
    markupAmount: markup,
    salePrice: Math.round((cost + markup) * 100) / 100,
    currency: row.currency,
    articul: row.articul,
    compatibleCar: row.compatible_car,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SELECT_PRODUCT = `SELECT * FROM inventory_products`;

function normalizeUnitAndViscosity(input: {
  type: ProductType;
  unit?: ProductUnit | null;
  viscosity?: string | null;
}): { unit: ProductUnit; viscosity: string | null } {
  const viscosity = input.viscosity?.trim() || null;
  if (input.type === "oil") {
    if (!viscosity) throw new ApiError(400, "Moy uchun viskozite (masalan 5W-30) kiritilishi shart", "VISCOSITY_REQUIRED");
    if (input.unit && input.unit !== "liter") throw new ApiError(400, "Moy uchun o'lchov birligi litr bo'lishi kerak", "INVALID_UNIT");
    return { unit: "liter", viscosity };
  }
  if (input.type === "filter") {
    if (input.unit && input.unit !== "piece") throw new ApiError(400, "Filtr uchun o'lchov birligi dona bo'lishi kerak", "INVALID_UNIT");
    return { unit: "piece", viscosity: null };
  }
  const unit = input.unit ?? "piece";
  if (unit === "liter") throw new ApiError(400, "Ehtiyot qism uchun litr o'lchovini ishlatib bo'lmaydi", "INVALID_UNIT");
  return { unit, viscosity: null };
}

async function insertAudit(
  tx: DbApi,
  productId: number,
  action: string,
  adminId: number | null,
  adminUsername: string | null,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await tx
    .prepare(
      `INSERT INTO inventory_audit_logs (product_id, action, admin_id, admin_username, metadata)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(productId, action, adminId, adminUsername, JSON.stringify(metadata));
}

interface CreateProductInput {
  name: string;
  type: ProductType;
  brand: string;
  viscosity?: string | null;
  unit?: ProductUnit;
  packageSize: string;
  initialQuantity?: number | string;
  currentQuantity?: number | string;
  minimumQuantity?: number | string;
  costPrice?: number | string;
  markupAmount?: number | string;
  currency?: Currency;
  articul?: string | null;
  compatibleCar?: string | null;
  isActive?: boolean;
}

async function createProduct(tx: DbApi, input: CreateProductInput, adminId: number, adminUsername: string): Promise<number> {
  const { unit, viscosity } = normalizeUnitAndViscosity({
    type: input.type,
    unit: input.unit,
    viscosity: input.viscosity,
  });
  const currency = normalizeCurrency(input.currency);
  const cost = parseMoney(currency, input.costPrice ?? 0, { field: "Tannarx" });
  const markup = parseMoney(currency, input.markupAmount ?? 0, { field: "Ustama" });
  const minimum = parseQuantity(input.minimumQuantity ?? 0, unit, { positive: false });
  const initial = parseQuantity(input.initialQuantity ?? input.currentQuantity ?? 0, unit, { positive: false });

  const inserted = await tx
    .prepare(
      `INSERT INTO inventory_products
         (name, type, brand, viscosity, unit, package_size, current_quantity, minimum_quantity,
          cost_price, markup_amount, currency, articul, compatible_car, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
       RETURNING id`,
    )
    .one<{ id: number }>(
      input.name,
      input.type,
      input.brand,
      viscosity,
      unit,
      input.packageSize,
      minimum,
      cost,
      markup,
      currency,
      input.articul ?? null,
      input.compatibleCar ?? null,
      input.isActive ?? true,
    );

  if (initial > 0) {
    await insertMovement(tx, {
      productId: inserted.id,
      quantity: initial,
      movementType: "purchase",
      adminId,
      note: "Boshlang'ich qoldiq",
      unitCost: cost,
      currency,
    });
  }

  await insertAudit(tx, inserted.id, "created", adminId, adminUsername, {
    name: input.name,
    type: input.type,
    unit,
    currency,
    initialQuantity: initial,
  });
  return inserted.id;
}

async function productDetail(id: number) {
  const product = await db.prepare(`${SELECT_PRODUCT} WHERE id = ?`).get<ProductRow>(id);
  if (!product) throw new ApiError(404, "Mahsulot topilmadi");
  const movements = await db
    .prepare(
      `SELECT m.*, u.username AS admin_username FROM inventory_movements m
         LEFT JOIN users u ON u.id = m.admin_id
        WHERE m.product_id = ? ORDER BY m.id DESC LIMIT 30`,
    )
    .all<any>(id);
  return {
    product: toProduct(product),
    movements: movements.map(toMovement),
  };
}

function toMovement(row: any): InventoryMovementDTO {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    productType: row.product_type,
    productUnit: row.product_unit,
    movementType: row.movement_type,
    quantity: Number(row.quantity),
    beforeQuantity: Number(row.before_quantity),
    afterQuantity: Number(row.after_quantity),
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    adminId: row.admin_id,
    adminUsername: row.admin_username ?? null,
    note: row.note,
    createdAt: row.created_at,
  };
}

function productFilters(parsed: z.infer<typeof listQuery>) {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (parsed.active === "true") clauses.push("is_active = TRUE");
  else if (parsed.active === "false") clauses.push("is_active = FALSE");
  if (parsed.type) {
    clauses.push("type = ?");
    params.push(parsed.type);
  }
  if (parsed.currency) {
    clauses.push("currency = ?");
    params.push(parsed.currency);
  }
  if (parsed.low_stock === "true") clauses.push("current_quantity <= minimum_quantity");
  if (parsed.q) {
    clauses.push(
      "(lower(name) LIKE lower(?) OR lower(coalesce(brand,'')) LIKE lower(?) OR lower(coalesce(articul,'')) LIKE lower(?) OR lower(coalesce(compatible_car,'')) LIKE lower(?))",
    );
    params.push(`%${parsed.q}%`, `%${parsed.q}%`, `%${parsed.q}%`, `%${parsed.q}%`);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", params };
}

router.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    const counts = await db
      .prepare(
        `SELECT count(*)::int AS products,
                count(*) FILTER (WHERE is_active)::int AS active,
                count(*) FILTER (WHERE is_active AND current_quantity <= minimum_quantity)::int AS low_stock
           FROM inventory_products`,
      )
      .one<{ products: number; active: number; low_stock: number }>();
    const values = await db
      .prepare(
        `SELECT currency, coalesce(sum(current_quantity * cost_price),0)::numeric AS value
           FROM inventory_products GROUP BY currency`,
      )
      .all<{ currency: Currency; value: number }>();
    const stats: InventoryStats = {
      products: counts.products,
      activeProducts: counts.active,
      lowStock: counts.low_stock,
      valueByCurrency: { UZS: 0, USD: 0 },
    };
    for (const row of values) {
      if (row.currency === "UZS" || row.currency === "USD") {
        stats.valueByCurrency[row.currency] = Number(row.value);
      }
    }
    res.json(stats);
  }),
);

router.get(
  "/low-stock",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .prepare(
        `${SELECT_PRODUCT} WHERE is_active = TRUE AND current_quantity <= minimum_quantity
          ORDER BY (current_quantity - minimum_quantity) ASC, name ASC LIMIT 100`,
      )
      .all<ProductRow>();
    res.json(rows.map(toProduct));
  }),
);

router.get(
  "/products",
  asyncHandler(async (req, res) => {
    const parsed = parseQuery(listQuery, req);
    const page = parsed.page ?? 1;
    const pageSize = parsed.pageSize ?? 25;
    const { where, params } = productFilters(parsed);
    const total =
      (await db.prepare(`SELECT count(*)::int AS count FROM inventory_products ${where}`).get<{ count: number }>(...params))
        ?.count ?? 0;
    const rows = await db
      .prepare(`${SELECT_PRODUCT} ${where} ORDER BY is_active DESC, name ASC LIMIT ? OFFSET ?`)
      .all<ProductRow>(...params, pageSize, (page - 1) * pageSize);
    res.json({ items: rows.map(toProduct), pagination: pageMeta(page, pageSize, total) });
  }),
);

router.post(
  "/products/bulk",
  asyncHandler(async (req, res) => {
    const input = parseBody(z.object({ products: z.array(createSchema).min(1).max(MAX_BULK_PRODUCTS) }), req);
    const ids = await db.transaction(async (tx) => {
      const created: number[] = [];
      for (const item of input.products) {
        created.push(await createProduct(tx, item, req.user!.id, req.user!.username));
      }
      return created;
    });
    const rows = await db
      .prepare(`${SELECT_PRODUCT} WHERE id IN (${ids.map(() => "?").join(",")}) ORDER BY name`)
      .all<ProductRow>(...ids);
    res.status(201).json(rows.map(toProduct));
  }),
);

router.post(
  "/products",
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req);
    const id = await db.transaction((tx) => createProduct(tx, input, req.user!.id, req.user!.username));
    const row = await db.prepare(`${SELECT_PRODUCT} WHERE id = ?`).get<ProductRow>(id);
    res.status(201).json(toProduct(row!));
  }),
);

router.get(
  "/products/:id",
  asyncHandler(async (req, res) => {
    res.json(await productDetail(idParam(req)));
  }),
);

router.patch(
  "/products/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    if (req.body && typeof req.body === "object" && ("currentQuantity" in req.body || "initialQuantity" in req.body)) {
      throw new ApiError(400, "Qoldiqni to'g'ridan-to'g'ri o'zgartirib bo'lmaydi. stock-in/consume/adjust dan foydalaning.", "STOCK_EDIT_FORBIDDEN");
    }
    const input = parseBody(updateSchema, req);
    await db.transaction(async (tx) => {
      const current = await tx.prepare(`${SELECT_PRODUCT} WHERE id = ? FOR UPDATE`).get<ProductRow>(id);
      if (!current) throw new ApiError(404, "Mahsulot topilmadi");

      const type = (input.type ?? current.type) as ProductType;
      const { unit, viscosity } = normalizeUnitAndViscosity({
        type,
        unit: input.unit ?? current.unit,
        viscosity: input.viscosity === undefined ? current.viscosity : input.viscosity,
      });
      const currency = normalizeCurrency(input.currency ?? current.currency);
      if (currency !== current.currency) {
        const movements =
          (await tx.prepare("SELECT count(*)::int AS count FROM inventory_movements WHERE product_id = ?").get<{ count: number }>(id))
            ?.count ?? 0;
        if (movements > 0) throw new ApiError(409, "Harakat tarixi mavjud mahsulot valyutasini o'zgartirib bo'lmaydi", "CURRENCY_LOCKED");
      }
      const cost = input.costPrice === undefined ? Number(current.cost_price) : parseMoney(currency, input.costPrice, { field: "Tannarx" });
      const markup =
        input.markupAmount === undefined ? Number(current.markup_amount) : parseMoney(currency, input.markupAmount, { field: "Ustama" });
      const minimum =
        input.minimumQuantity === undefined
          ? Number(current.minimum_quantity)
          : parseQuantity(input.minimumQuantity, unit, { positive: false });

      await tx
        .prepare(
          `UPDATE inventory_products SET
             name = ?, type = ?, brand = ?, viscosity = ?, unit = ?, package_size = ?, minimum_quantity = ?,
             cost_price = ?, markup_amount = ?, currency = ?, articul = ?, compatible_car = ?, is_active = ?,
             updated_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS')
           WHERE id = ?`,
        )
        .run(
          input.name ?? current.name,
          type,
          input.brand ?? current.brand ?? "",
          viscosity,
          unit,
          input.packageSize ?? current.package_size ?? "",
          minimum,
          cost,
          markup,
          currency,
          input.articul === undefined ? current.articul : input.articul,
          input.compatibleCar === undefined ? current.compatible_car : input.compatibleCar,
          input.isActive ?? current.is_active,
          id,
        );
      await insertAudit(tx, id, "updated", req.user!.id, req.user!.username, { name: input.name ?? current.name });
    });
    res.json(await productDetail(id));
  }),
);

router.post(
  "/products/:id/stock-in",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(stockInSchema, req);
    await db.transaction(async (tx) => {
      const product = await tx.prepare(`${SELECT_PRODUCT} WHERE id = ? FOR UPDATE`).get<ProductRow>(id);
      if (!product) throw new ApiError(404, "Mahsulot topilmadi");
      const quantity = parseQuantity(input.quantity, product.unit, { positive: true });
      const note = [input.note, input.supplier ? `Yetkazib beruvchi: ${input.supplier}` : ""].filter(Boolean).join(". ");
      const { movement } = await insertMovement(tx, {
        productId: id,
        quantity,
        movementType: "purchase",
        adminId: req.user!.id,
        note: note || "Omborga qabul",
        unitCost: input.unitCost,
        currency: product.currency,
      });
      await insertAudit(tx, id, "stock_in", req.user!.id, req.user!.username, {
        quantity,
        movementId: movement.id,
      });
    });
    res.json(await productDetail(id));
  }),
);

router.post(
  "/products/:id/consume",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(consumeSchema, req);
    await db.transaction(async (tx) => {
      const product = await tx.prepare(`${SELECT_PRODUCT} WHERE id = ? FOR UPDATE`).get<ProductRow>(id);
      if (!product) throw new ApiError(404, "Mahsulot topilmadi");
      if (input.worklogId) {
        const log = await tx.prepare("SELECT id FROM work_logs WHERE id = ?").get(input.worklogId);
        if (!log) throw new ApiError(404, "Ish yozuvi topilmadi");
      }
      const quantity = parseQuantity(input.quantity, product.unit, { positive: true });
      const { movement } = await insertMovement(tx, {
        productId: id,
        quantity: -quantity,
        movementType: "consumption",
        referenceType: input.worklogId ? "worklog" : null,
        referenceId: input.worklogId ?? null,
        adminId: req.user!.id,
        note: input.note || "Sarflandi",
      });
      await insertAudit(tx, id, "consumed", req.user!.id, req.user!.username, {
        quantity,
        movementId: movement.id,
        worklogId: input.worklogId ?? null,
      });
    });
    res.json(await productDetail(id));
  }),
);

router.post(
  "/products/:id/adjust",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(adjustSchema, req);
    const hasTarget = input.currentQuantity !== undefined && input.currentQuantity !== "";
    const hasDelta = input.quantity !== undefined && input.quantity !== "";
    if (hasTarget === hasDelta) {
      throw new ApiError(400, "Yangi qoldiq YOKI o'zgarish miqdori — faqat bittasini yuboring", "ADJUST_AMBIGUOUS");
    }
    await db.transaction(async (tx) => {
      const product = await tx.prepare(`${SELECT_PRODUCT} WHERE id = ? FOR UPDATE`).get<ProductRow>(id);
      if (!product) throw new ApiError(404, "Mahsulot topilmadi");

      let delta: number;
      if (hasTarget) {
        const target = parseQuantity(input.currentQuantity, product.unit, { positive: false });
        delta = roundQuantity(target - Number(product.current_quantity));
      } else {
        delta = parseQuantity(input.quantity, product.unit, { signed: true });
      }
      if (!delta) throw new ApiError(400, "O'zgarish miqdori nolga teng", "ADJUST_ZERO");

      const { movement } = await insertMovement(tx, {
        productId: id,
        quantity: delta,
        movementType: "adjustment",
        adminId: req.user!.id,
        note: `Tuzatish: ${input.reason}`,
      });
      await insertAudit(tx, id, "adjusted", req.user!.id, req.user!.username, {
        delta,
        reason: input.reason,
        movementId: movement.id,
      });
    });
    res.json(await productDetail(id));
  }),
);

router.post(
  "/products/:id/archive",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    await db.transaction(async (tx) => {
      const product = await tx.prepare(`${SELECT_PRODUCT} WHERE id = ? FOR UPDATE`).get<ProductRow>(id);
      if (!product) throw new ApiError(404, "Mahsulot topilmadi");
      await tx.prepare("UPDATE inventory_products SET is_active = FALSE WHERE id = ?").run(id);
      await insertAudit(tx, id, "archived", req.user!.id, req.user!.username, { name: product.name });
    });
    res.json(await productDetail(id));
  }),
);

router.post(
  "/products/:id/restore",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    await db.transaction(async (tx) => {
      const product = await tx.prepare(`${SELECT_PRODUCT} WHERE id = ? FOR UPDATE`).get<ProductRow>(id);
      if (!product) throw new ApiError(404, "Mahsulot topilmadi");
      await tx.prepare("UPDATE inventory_products SET is_active = TRUE WHERE id = ?").run(id);
      await insertAudit(tx, id, "restored", req.user!.id, req.user!.username, { name: product.name });
    });
    res.json(await productDetail(id));
  }),
);

router.delete(
  "/products/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    await db.transaction(async (tx) => {
      const product = await tx.prepare(`${SELECT_PRODUCT} WHERE id = ? FOR UPDATE`).get<ProductRow>(id);
      if (!product) throw new ApiError(404, "Mahsulot topilmadi");
      if (Number(product.current_quantity) > 0) {
        throw new ApiError(
          409,
          "Qoldig'i mavjud mahsulotni o'chirib bo'lmaydi. Avval qoldiqni nolga tushiring yoki arxivlang.",
          "PRODUCT_HAS_STOCK",
        );
      }
      await insertAudit(tx, id, "deleted", req.user!.id, req.user!.username, {
        name: product.name,
        type: product.type,
        unit: product.unit,
      });
      await tx.prepare("DELETE FROM inventory_products WHERE id = ?").run(id);
    });
    res.status(204).end();
  }),
);

router.get(
  "/movements",
  asyncHandler(async (req, res) => {
    const parsed = parseQuery(movementQuery, req);
    const page = parsed.page ?? 1;
    const pageSize = parsed.pageSize ?? 40;
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (parsed.product_id) {
      clauses.push("m.product_id = ?");
      params.push(parsed.product_id);
    }
    if (parsed.movement_type) {
      clauses.push("m.movement_type = ?");
      params.push(parsed.movement_type);
    }
    if (parsed.date_from) {
      clauses.push("m.created_at >= ?");
      params.push(parsed.date_from);
    }
    if (parsed.date_to) {
      clauses.push("m.created_at <= ?");
      params.push(`${parsed.date_to} 23:59:59`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const total =
      (await db.prepare(`SELECT count(*)::int AS count FROM inventory_movements m ${where}`).get<{ count: number }>(...params))
        ?.count ?? 0;
    const rows = await db
      .prepare(
        `SELECT m.*, u.username AS admin_username FROM inventory_movements m
           LEFT JOIN users u ON u.id = m.admin_id
           ${where} ORDER BY m.id DESC LIMIT ? OFFSET ?`,
      )
      .all<any>(...params, pageSize, (page - 1) * pageSize);
    res.json({ items: rows.map(toMovement), pagination: pageMeta(page, pageSize, total) });
  }),
);

router.get(
  "/audit",
  asyncHandler(async (req, res) => {
    const parsed = parseQuery(auditQuery, req);
    const page = parsed.page ?? 1;
    const pageSize = parsed.pageSize ?? 40;
    const where = parsed.product_id ? "WHERE product_id = ?" : "";
    const params = parsed.product_id ? [parsed.product_id] : [];
    const total =
      (await db.prepare(`SELECT count(*)::int AS count FROM inventory_audit_logs ${where}`).get<{ count: number }>(...params))
        ?.count ?? 0;
    const rows = await db
      .prepare(`SELECT * FROM inventory_audit_logs ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all<AuditRow>(...params, pageSize, (page - 1) * pageSize);
    res.json({ items: rows.map(toAudit), pagination: pageMeta(page, pageSize, total) });
  }),
);

router.get(
  "/export/products",
  asyncHandler(async (req, res) => {
    const parsed = parseQuery(listQuery.omit({ page: true, pageSize: true }), req);
    const { where, params } = productFilters(parsed);
    const rows = await db.prepare(`${SELECT_PRODUCT} ${where} ORDER BY name`).all<ProductRow>(...params);
    const csv = toCsv(
      ["ID", "Nomi", "Turi", "Brend", "Viskozite", "Birlik", "Qoldiq", "Minimum", "Tannarx", "Ustama", "Sotuv narxi", "Valyuta", "Articul", "Mos avtomobil", "Faol"],
      rows.map((p) => {
        const dto = toProduct(p);
        return [
          dto.id,
          dto.name,
          dto.type,
          dto.brand,
          dto.viscosity ?? "",
          dto.unit,
          dto.currentQuantity,
          dto.minimumQuantity,
          dto.costPrice,
          dto.markupAmount,
          dto.salePrice,
          dto.currency,
          dto.articul ?? "",
          dto.compatibleCar ?? "",
          dto.isActive ? "ha" : "yo'q",
        ];
      }),
    );
    sendCsv(res, `ombor-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  }),
);

router.get(
  "/export/movements",
  asyncHandler(async (req, res) => {
    const parsed = parseQuery(movementQuery.omit({ page: true, pageSize: true }), req);
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (parsed.product_id) {
      clauses.push("m.product_id = ?");
      params.push(parsed.product_id);
    }
    if (parsed.movement_type) {
      clauses.push("m.movement_type = ?");
      params.push(parsed.movement_type);
    }
    if (parsed.date_from) {
      clauses.push("m.created_at >= ?");
      params.push(parsed.date_from);
    }
    if (parsed.date_to) {
      clauses.push("m.created_at <= ?");
      params.push(`${parsed.date_to} 23:59:59`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await db
      .prepare(
        `SELECT m.*, u.username AS admin_username FROM inventory_movements m
           LEFT JOIN users u ON u.id = m.admin_id ${where} ORDER BY m.id DESC LIMIT 10000`,
      )
      .all<any>(...params);
    const csv = toCsv(
      ["ID", "Mahsulot", "Turi", "Birlik", "Harakat", "Miqdor", "Oldin", "Keyin", "Manba", "Admin", "Izoh", "Sana"],
      rows.map((m) => [
        m.id,
        m.product_name,
        m.product_type,
        m.product_unit,
        m.movement_type,
        m.quantity,
        m.before_quantity,
        m.after_quantity,
        m.reference_type ? `${m.reference_type}#${m.reference_id ?? ""}` : "",
        m.admin_username ?? "",
        m.note,
        m.created_at,
      ]),
    );
    sendCsv(res, `ombor-harakatlar-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  }),
);

export default router;
