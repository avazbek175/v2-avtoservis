import { Router } from "express";
import { z } from "zod";
import type { PublicWorklogDTO } from "@avtoservis/shared";
import { db } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler, pageMeta } from "../../lib/http";
import { parseQuery } from "../../middleware/validate";
import { idParam } from "../../lib/params";
import { toPublicSettings } from "../../lib/settings";
import { toServiceDTO, type ServiceRow } from "../../lib/dto";
import { getSettingsMap } from "../settings/settings.service";

const router = Router();

router.get(
  "/settings",
  asyncHandler(async (_req, res) => {
    res.json(toPublicSettings(await getSettingsMap()));
  }),
);

const SELECT_SERVICE = `
  SELECT id, name, description, benefits, image, icon, price,
         price_amount, price_currency, sort_order, is_active, created_at
    FROM services`;

router.get(
  "/services",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .prepare(`${SELECT_SERVICE} WHERE is_active = TRUE ORDER BY sort_order ASC, id ASC`)
      .all<ServiceRow>();
    res.json(rows.map(toServiceDTO));
  }),
);

router.get(
  "/services/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const row = await db
      .prepare(`${SELECT_SERVICE} WHERE id = ? AND is_active = TRUE`)
      .get<ServiceRow>(id);
    if (!row) throw new ApiError(404, "Xizmat topilmadi");
    res.json(toServiceDTO(row));
  }),
);

const worklogQuery = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

interface PublicWorklogRow {
  id: number;
  title: string;
  car_make: string | null;
  car_model: string | null;
  service_type: string;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  master_name: string | null;
}

async function publicWorklogList(page: number, pageSize: number) {
  const settings = await getSettingsMap();
  if (!settings.worklog.public_show) return { items: [] as PublicWorklogDTO[], pagination: pageMeta(page, pageSize, 0) };

  const where = "WHERE w.is_public = TRUE AND w.status = 'Tugallangan'";
  const total =
    (await db.prepare(`SELECT count(*)::int AS count FROM work_logs w ${where}`).get<{ count: number }>())?.count ?? 0;
  const rows = await db
    .prepare(
      `SELECT w.id, w.title, w.car_make, w.car_model, w.service_type, w.description,
              w.start_date, w.end_date, u.full_name AS master_name
         FROM work_logs w
         LEFT JOIN users u ON u.id = w.master_id
         ${where}
         ORDER BY coalesce(w.end_date, w.created_at) DESC, w.id DESC
         LIMIT ? OFFSET ?`,
    )
    .all<PublicWorklogRow>(pageSize, (page - 1) * pageSize);

  const ids = rows.map((row) => row.id);
  const imagesByLog = new Map<number, string[]>();
  if (ids.length) {
    const images = await db
      .prepare(`SELECT work_log_id, image_path FROM work_log_images WHERE work_log_id IN (${ids.map(() => "?").join(",")}) ORDER BY id ASC`)
      .all<{ work_log_id: number; image_path: string }>(...ids);
    for (const image of images) {
      const list = imagesByLog.get(image.work_log_id) ?? [];
      list.push(image.image_path);
      imagesByLog.set(image.work_log_id, list);
    }
  }

  const items: PublicWorklogDTO[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    carMake: row.car_make ?? "",
    carModel: row.car_model ?? "",
    serviceType: row.service_type,
    description: row.description ?? "",
    startDate: row.start_date,
    endDate: row.end_date,
    masterName: row.master_name,
    images: imagesByLog.get(row.id) ?? [],
  }));
  return { items, pagination: pageMeta(page, pageSize, total) };
}

router.get(
  "/worklogs",
  asyncHandler(async (req, res) => {
    const query = parseQuery(worklogQuery, req);
    res.json(await publicWorklogList(query.page ?? 1, query.pageSize ?? 12));
  }),
);

router.get(
  "/worklogs/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const settings = await getSettingsMap();
    if (!settings.worklog.public_show) throw new ApiError(404, "Ishlar galereyasi o'chirilgan");
    const row = await db
      .prepare(
        `SELECT w.id FROM work_logs w
          WHERE w.id = ? AND w.is_public = TRUE AND w.status = 'Tugallangan'`,
      )
      .get<{ id: number }>(id);
    if (!row) throw new ApiError(404, "Ish topilmadi");
    const list = await publicWorklogList(1, 100);
    const found = list.items.find((item) => item.id === id);
    if (!found) throw new ApiError(404, "Ish topilmadi");
    res.json(found);
  }),
);

export default router;
