import { Router, type Request } from "express";
import { z } from "zod";
import type {
  Currency,
  WorklogDetailDTO,
  WorklogDTO,
  WorklogImageDTO,
  WorklogMaterialDTO,
  WorklogStatus,
} from "@avtoservis/shared";
import { db, type DbApi } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler, pageMeta } from "../../lib/http";
import { parseBody, parseQuery } from "../../middleware/validate";
import { idParam } from "../../lib/params";
import { isSuperAdmin } from "../../auth/middleware";
import { normalizeCurrency, parseMoney, parseQuantity } from "../../lib/money";
import { insertMovement, roundQuantity } from "../../lib/inventory-ledger";
import {
  deleteStoredFile,
  makeUploader,
  MAX_WORK_IMAGE_BYTES,
  saveFile,
} from "../../lib/storage";

const router = Router();
const MAX_MATERIALS = 20;
const MAX_IMAGES_PER_LOG = 15;
const uploader = makeUploader(MAX_WORK_IMAGE_BYTES, 10);

const SELECT_WORKLOG = `
  SELECT w.*, u.full_name AS master_name
    FROM work_logs w
    LEFT JOIN users u ON u.id = w.master_id`;

export interface WorklogRow {
  id: number;
  master_id: number;
  master_name: string | null;
  title: string;
  customer_name: string | null;
  customer_phone: string | null;
  car_make: string | null;
  car_model: string | null;
  car_plate: string | null;
  car_year: string | null;
  service_type: string;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  price: number;
  currency: Currency;
  status: WorklogStatus;
  is_public: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface ImageRow {
  id: number;
  work_log_id: number;
  image_path: string;
  original_filename: string | null;
  object_key: string | null;
  created_at: string;
}

interface MaterialRow {
  id: number;
  product_id: number | null;
  product_name: string;
  product_type: string;
  product_unit: string;
  quantity: number;
}

export function toWorklogDTO(row: WorklogRow): WorklogDTO {
  return {
    id: row.id,
    masterId: row.master_id,
    masterName: row.master_name,
    title: row.title,
    customerName: row.customer_name ?? "",
    customerPhone: row.customer_phone ?? "",
    carMake: row.car_make ?? "",
    carModel: row.car_model ?? "",
    carPlate: row.car_plate ?? "",
    carYear: row.car_year,
    serviceType: row.service_type,
    description: row.description ?? "",
    startDate: row.start_date,
    endDate: row.end_date,
    price: Number(row.price),
    currency: row.currency,
    status: row.status,
    isPublic: row.is_public,
    notes: row.notes ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toImageDTO(row: ImageRow): WorklogImageDTO {
  return {
    id: row.id,
    workLogId: row.work_log_id,
    url: row.image_path,
    originalFilename: row.original_filename ?? "",
    createdAt: row.created_at,
  };
}

function toMaterialDTO(row: MaterialRow): WorklogMaterialDTO {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    productType: row.product_type,
    productUnit: row.product_unit,
    quantity: Number(row.quantity),
  };
}

const dateString = z
  .union([z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Sana YYYY-MM-DD formatida bo'lishi kerak"), z.literal("")])
  .optional()
  .nullable();

const materialSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantity: z.union([z.number(), z.string().trim().min(1)]),
});

const baseSchema = z.object({
  title: z.string().trim().min(1).max(200),
  customerName: z.string().trim().max(120).optional().default(""),
  customerPhone: z.string().trim().max(40).optional().default(""),
  carMake: z.string().trim().max(80).optional().default(""),
  carModel: z.string().trim().max(80).optional().default(""),
  carPlate: z.string().trim().max(40).optional().default(""),
  carYear: z.string().trim().max(10).optional().nullable(),
  serviceType: z.string().trim().min(1).max(120),
  description: z.string().trim().max(4000).optional().default(""),
  startDate: dateString,
  endDate: dateString,
  price: z.union([z.number(), z.string().trim().max(40)]).optional(),
  currency: z.enum(["UZS", "USD"]).optional(),
  status: z.enum(["Jarayonda", "Tugallangan"]).optional(),
  isPublic: z.boolean().optional(),
  notes: z.string().trim().max(2000).optional().default(""),
  masterId: z.coerce.number().int().positive().optional(),
  materials: z.array(materialSchema).max(MAX_MATERIALS).optional(),
});

const createSchema = baseSchema;
const updateSchema = baseSchema.partial();

async function resolveServiceType(input: string, current?: string | null): Promise<string> {
  const value = input.trim();
  if (!value) throw new ApiError(400, "Xizmat turi kiritilishi shart", "INVALID_SERVICE_TYPE");
  if (current && value.toLowerCase() === current.trim().toLowerCase()) return current.trim();
  const row = await db
    .prepare("SELECT name FROM services WHERE lower(name) = lower(?) AND is_active = TRUE")
    .get<{ name: string }>(value);
  if (!row) {
    throw new ApiError(400, `Xizmat katalogida faol "${value}" topilmadi`, "INVALID_SERVICE_TYPE");
  }
  return row.name;
}

async function assertMaster(masterId: number): Promise<void> {
  const user = await db
    .prepare("SELECT id, is_active FROM users WHERE id = ? AND role IN ('master','super_admin')")
    .get<{ id: number; is_active: boolean }>(masterId);
  if (!user || !user.is_active) throw new ApiError(400, "Usta topilmadi yoki faol emas", "INVALID_MASTER");
}

async function loadWorklog(id: number, userId: number, superAdmin: boolean, forUpdate = false): Promise<WorklogRow> {
  const row = await db
    .prepare(`${SELECT_WORKLOG} WHERE w.id = ?${forUpdate ? " FOR UPDATE OF w" : ""}`)
    .get<WorklogRow>(id);
  if (!row) throw new ApiError(404, "Ish yozuvi topilmadi");
  if (!superAdmin && row.master_id !== userId) {
    throw new ApiError(403, "Bu ish yozuviga ruxsatingiz yo'q", "FORBIDDEN");
  }
  return row;
}

function normalizeDate(value: string | null | undefined): string | null {
  if (value === undefined || value === null || !value.trim()) return null;
  return value.trim();
}

function validateDateRange(start: string | null, end: string | null): void {
  if (start && end && end < start) {
    throw new ApiError(400, "Tugash sanasi boshlanish sanasidan oldin bo'lishi mumkin emas", "INVALID_DATE_RANGE");
  }
}

async function replaceMaterials(
  tx: DbApi,
  worklogId: number,
  items: { productId: number; quantity: number | string }[],
  adminId: number,
): Promise<void> {
  // Reverse previously consumed materials so the ledger stays balanced.
  const existing = await tx
    .prepare("SELECT product_id, quantity FROM service_materials WHERE work_log_id = ?")
    .all<{ product_id: number | null; quantity: number }>(worklogId);
  for (const item of existing) {
    if (!item.product_id) continue;
    await insertMovement(tx, {
      productId: item.product_id,
      quantity: roundQuantity(Number(item.quantity)),
      movementType: "adjustment",
      referenceType: "worklog",
      referenceId: worklogId,
      adminId,
      note: "Ish materiallari qaytarildi (tahrirlash)",
    });
  }
  await tx.prepare("DELETE FROM service_materials WHERE work_log_id = ?").run(worklogId);

  for (const item of items) {
    const product = await tx
      .prepare("SELECT * FROM inventory_products WHERE id = ? FOR UPDATE")
      .get<{ id: number; name: string; type: string; unit: string; is_active: boolean }>(item.productId);
    if (!product) throw new ApiError(404, `Mahsulot topilmadi (ID ${item.productId})`, "PRODUCT_NOT_FOUND");
    if (!product.is_active) throw new ApiError(400, `"${product.name}" arxivlangan mahsulot`, "PRODUCT_INACTIVE");

    const quantity = parseQuantity(item.quantity, product.unit, { positive: true });
    const { movement } = await insertMovement(tx, {
      productId: product.id,
      quantity: -quantity,
      movementType: "consumption",
      referenceType: "worklog",
      referenceId: worklogId,
      adminId,
      note: "Ish uchun material sarfi",
    });
    await tx
      .prepare(
        `INSERT INTO service_materials
           (work_log_id, product_id, product_name, product_type, product_unit, quantity, movement_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(worklogId, product.id, product.name, product.type, product.unit, quantity, movement.id);
  }
}

const listQuery = z.object({
  q: z.string().trim().max(120).optional(),
  service_type: z.string().trim().max(120).optional(),
  status: z.enum(["Jarayonda", "Tugallangan"]).optional(),
  date_from: z.string().trim().max(20).optional(),
  date_to: z.string().trim().max(20).optional(),
  master_id: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

interface Filters {
  where: string;
  params: unknown[];
}

function buildFilters(req: Request, parsed: z.infer<typeof listQuery>): Filters {
  if (!req.user) throw new ApiError(401, "Authentication required");
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (!isSuperAdmin(req)) {
    clauses.push("w.master_id = ?");
    params.push(req.user.id);
  } else if (parsed.master_id) {
    clauses.push("w.master_id = ?");
    params.push(parsed.master_id);
  }
  if (parsed.q) {
    clauses.push(
      "(lower(w.title) LIKE lower(?) OR lower(coalesce(w.customer_name,'')) LIKE lower(?) OR lower(coalesce(w.car_plate,'')) LIKE lower(?) OR lower(coalesce(w.car_model,'')) LIKE lower(?))",
    );
    params.push(`%${parsed.q}%`, `%${parsed.q}%`, `%${parsed.q}%`, `%${parsed.q}%`);
  }
  if (parsed.service_type) {
    clauses.push("lower(w.service_type) = lower(?)");
    params.push(parsed.service_type);
  }
  if (parsed.status) {
    clauses.push("w.status = ?");
    params.push(parsed.status);
  }
  if (parsed.date_from) {
    clauses.push("coalesce(w.start_date, w.created_at) >= ?");
    params.push(parsed.date_from);
  }
  if (parsed.date_to) {
    clauses.push("coalesce(w.start_date, w.created_at) <= ?");
    params.push(`${parsed.date_to} 23:59:59`);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", params };
}

async function worklogDetail(id: number): Promise<WorklogDetailDTO> {
  const row = await db.prepare(`${SELECT_WORKLOG} WHERE w.id = ?`).get<WorklogRow>(id);
  if (!row) throw new ApiError(404, "Ish yozuvi topilmadi");
  const [images, materials] = await Promise.all([
    db.prepare("SELECT * FROM work_log_images WHERE work_log_id = ? ORDER BY id ASC").all<ImageRow>(id),
    db.prepare("SELECT * FROM service_materials WHERE work_log_id = ? ORDER BY id ASC").all<MaterialRow>(id),
  ]);
  return {
    ...toWorklogDTO(row),
    images: images.map(toImageDTO),
    materials: materials.map(toMaterialDTO),
  };
}

router.get(
  "/services",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .prepare("SELECT id, name FROM services WHERE is_active = TRUE ORDER BY sort_order ASC, id ASC")
      .all<{ id: number; name: string }>();
    res.json(rows);
  }),
);

router.get(
  "/stats",
  asyncHandler(async (req, res) => {
    const parsed = parseQuery(listQuery, req);
    const { where, params } = buildFilters(req, parsed);
    const rows = await db
      .prepare(
        `SELECT w.currency, coalesce(sum(w.price),0)::numeric AS earnings, count(*)::int AS count
           FROM work_logs w ${where}
          GROUP BY w.currency`,
      )
      .all<{ currency: Currency; earnings: number; count: number }>(...params);
    const stats = {
      UZS: { earnings: 0, count: 0 },
      USD: { earnings: 0, count: 0 },
    };
    for (const row of rows) {
      if (row.currency === "UZS" || row.currency === "USD") {
        stats[row.currency] = { earnings: Number(row.earnings), count: Number(row.count) };
      }
    }
    res.json(stats);
  }),
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = parseQuery(listQuery, req);
    const page = parsed.page ?? 1;
    const pageSize = parsed.pageSize ?? 20;
    const { where, params } = buildFilters(req, parsed);
    const total =
      (await db.prepare(`SELECT count(*)::int AS count FROM work_logs w ${where}`).get<{ count: number }>(...params))
        ?.count ?? 0;
    const rows = await db
      .prepare(`${SELECT_WORKLOG} ${where} ORDER BY w.created_at DESC, w.id DESC LIMIT ? OFFSET ?`)
      .all<WorklogRow>(...params, pageSize, (page - 1) * pageSize);
    res.json({ items: rows.map(toWorklogDTO), pagination: pageMeta(page, pageSize, total) });
  }),
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req);
    const superAdmin = isSuperAdmin(req);
    const masterId = superAdmin ? input.masterId ?? req.user!.id : req.user!.id;
    if (superAdmin && input.masterId) await assertMaster(input.masterId);
    if (input.materials?.length && !superAdmin) {
      throw new ApiError(403, "Materiallarni faqat super admin kiritadi", "FORBIDDEN");
    }
    if (input.isPublic && !superAdmin) {
      throw new ApiError(403, "Ommaviy ko'rsatishni faqat super admin boshqaradi", "FORBIDDEN");
    }

    const serviceType = await resolveServiceType(input.serviceType);
    const currency = normalizeCurrency(input.currency);
    const price = parseMoney(currency, input.price ?? 0, { field: "Narx" });
    const startDate = normalizeDate(input.startDate);
    const endDate = normalizeDate(input.endDate);
    validateDateRange(startDate, endDate);

    const id = await db.transaction(async (tx) => {
      const inserted = await tx
        .prepare(
          `INSERT INTO work_logs
             (master_id, title, customer_name, customer_phone, car_make, car_model, car_plate, car_year,
              service_type, description, start_date, end_date, price, currency, status, is_public, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           RETURNING id`,
        )
        .one<{ id: number }>(
          masterId,
          input.title,
          input.customerName,
          input.customerPhone,
          input.carMake,
          input.carModel,
          input.carPlate,
          input.carYear ?? null,
          serviceType,
          input.description,
          startDate,
          endDate,
          price,
          currency,
          input.status ?? "Jarayonda",
          superAdmin ? Boolean(input.isPublic) : false,
          input.notes,
        );

      if (superAdmin && input.materials?.length) {
        await replaceMaterials(tx, inserted.id, input.materials, req.user!.id);
      }
      return inserted.id;
    });

    res.status(201).json(await worklogDetail(id));
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    await loadWorklog(id, req.user!.id, isSuperAdmin(req));
    res.json(await worklogDetail(id));
  }),
);

router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(updateSchema, req);
    const superAdmin = isSuperAdmin(req);

    await db.transaction(async (tx) => {
      const current = await tx
        .prepare(`${SELECT_WORKLOG} WHERE w.id = ? FOR UPDATE OF w`)
        .get<WorklogRow>(id);
      if (!current) throw new ApiError(404, "Ish yozuvi topilmadi");
      if (!superAdmin && current.master_id !== req.user!.id) {
        throw new ApiError(403, "Bu ish yozuviga ruxsatingiz yo'q", "FORBIDDEN");
      }
      if (!superAdmin && (input.materials !== undefined || input.isPublic !== undefined || input.masterId !== undefined)) {
        throw new ApiError(403, "Bu maydonlarni faqat super admin o'zgartiradi", "FORBIDDEN");
      }
      if (input.masterId && input.masterId !== current.master_id) await assertMaster(input.masterId);

      const serviceType =
        input.serviceType !== undefined
          ? await resolveServiceType(input.serviceType, current.service_type)
          : current.service_type;
      const currency = normalizeCurrency(input.currency ?? current.currency);
      const price =
        input.price === undefined ? Number(current.price) : parseMoney(currency, input.price, { field: "Narx" });
      const startDate = input.startDate === undefined ? current.start_date : normalizeDate(input.startDate);
      const endDate = input.endDate === undefined ? current.end_date : normalizeDate(input.endDate);
      validateDateRange(startDate, endDate);

      await tx
        .prepare(
          `UPDATE work_logs SET
             master_id = ?, title = ?, customer_name = ?, customer_phone = ?, car_make = ?, car_model = ?,
             car_plate = ?, car_year = ?, service_type = ?, description = ?, start_date = ?, end_date = ?,
             price = ?, currency = ?, status = ?, is_public = ?, notes = ?,
             updated_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS')
           WHERE id = ?`,
        )
        .run(
          input.masterId ?? current.master_id,
          input.title ?? current.title,
          input.customerName ?? current.customer_name ?? "",
          input.customerPhone ?? current.customer_phone ?? "",
          input.carMake ?? current.car_make ?? "",
          input.carModel ?? current.car_model ?? "",
          input.carPlate ?? current.car_plate ?? "",
          input.carYear === undefined ? current.car_year : input.carYear,
          serviceType,
          input.description ?? current.description ?? "",
          startDate,
          endDate,
          price,
          currency,
          input.status ?? current.status,
          superAdmin ? input.isPublic ?? current.is_public : current.is_public,
          input.notes ?? current.notes ?? "",
          id,
        );

      if (superAdmin && input.materials !== undefined) {
        await replaceMaterials(tx, id, input.materials, req.user!.id);
      }
    });

    res.json(await worklogDetail(id));
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const superAdmin = isSuperAdmin(req);
    const images: ImageRow[] = [];

    await db.transaction(async (tx) => {
      const current = await tx
        .prepare(`${SELECT_WORKLOG} WHERE w.id = ? FOR UPDATE OF w`)
        .get<WorklogRow>(id);
      if (!current) throw new ApiError(404, "Ish yozuvi topilmadi");
      if (!superAdmin && current.master_id !== req.user!.id) {
        throw new ApiError(403, "Bu ish yozuviga ruxsatingiz yo'q", "FORBIDDEN");
      }
      const existingMaterials = await tx
        .prepare("SELECT product_id, quantity FROM service_materials WHERE work_log_id = ?")
        .all<{ product_id: number | null; quantity: number }>(id);
      for (const material of existingMaterials) {
        if (!material.product_id) continue;
        await insertMovement(tx, {
          productId: material.product_id,
          quantity: roundQuantity(Number(material.quantity)),
          movementType: "adjustment",
          referenceType: "worklog",
          referenceId: id,
          adminId: req.user!.id,
          note: "Ish o'chirildi: material qaytarildi",
        });
      }
      const imageRows = await tx
        .prepare("SELECT * FROM work_log_images WHERE work_log_id = ?")
        .all<ImageRow>(id);
      images.push(...imageRows);
      await tx.prepare("DELETE FROM work_logs WHERE id = ?").run(id);
    });

    for (const image of images) {
      await deleteStoredFile(image.object_key, image.image_path);
    }
    res.status(204).end();
  }),
);

router.post(
  "/:id/images",
  uploader.fields([
    { name: "files", maxCount: 10 },
    { name: "file", maxCount: 10 },
  ]),
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const superAdmin = isSuperAdmin(req);
    await loadWorklog(id, req.user!.id, superAdmin);

    const filesMap = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
    const files = [...(filesMap.files ?? []), ...(filesMap.file ?? [])];
    if (!files.length) throw new ApiError(400, "Rasm tanlanmagan", "NO_FILE");

    const existing =
      (await db.prepare("SELECT count(*)::int AS count FROM work_log_images WHERE work_log_id = ?").get<{ count: number }>(id))
        ?.count ?? 0;
    if (existing + files.length > MAX_IMAGES_PER_LOG) {
      throw new ApiError(400, `Bitta ish uchun ko'pi bilan ${MAX_IMAGES_PER_LOG} ta rasm`, "TOO_MANY_IMAGES");
    }

    const saved: { row: ImageRow; objectKey: string }[] = [];
    try {
      for (const file of files) {
        const stored = await saveFile(file, "work");
        const row = await db
          .prepare(
            `INSERT INTO work_log_images (work_log_id, image_path, original_filename, object_key)
             VALUES (?, ?, ?, ?) RETURNING *`,
          )
          .one<ImageRow>(id, stored.url, stored.originalName, stored.objectKey);
        saved.push({ row, objectKey: stored.objectKey });
      }
    } catch (error) {
      for (const item of saved) {
        await db.prepare("DELETE FROM work_log_images WHERE id = ?").run(item.row.id);
        await deleteStoredFile(item.objectKey, item.row.image_path);
      }
      throw error;
    }

    res.status(201).json(saved.map((item) => toImageDTO(item.row)));
  }),
);

router.delete(
  "/images/:imageId",
  asyncHandler(async (req, res) => {
    const imageId = idParam(req, "imageId");
    const superAdmin = isSuperAdmin(req);
    const row = await db
      .prepare(
        `SELECT i.*, w.master_id FROM work_log_images i
           JOIN work_logs w ON w.id = i.work_log_id
          WHERE i.id = ?`,
      )
      .get<ImageRow & { master_id: number }>(imageId);
    if (!row) throw new ApiError(404, "Rasm topilmadi");
    if (!superAdmin && row.master_id !== req.user!.id) {
      throw new ApiError(403, "Bu rasmga ruxsatingiz yo'q", "FORBIDDEN");
    }
    await db.prepare("DELETE FROM work_log_images WHERE id = ?").run(imageId);
    await deleteStoredFile(row.object_key, row.image_path);
    res.status(204).end();
  }),
);

export default router;
