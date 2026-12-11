import { Router } from "express";
import { z } from "zod";
import { db } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler } from "../../lib/http";
import { parseBody } from "../../middleware/validate";
import { idParam } from "../../lib/params";
import { toServiceDTO, type ServiceRow } from "../../lib/dto";
import { mediaUrl, text } from "../../lib/validate";
import { normalizeCurrency, parseMoney } from "../../lib/money";

const router = Router();
const SELECT_SERVICE = `
  SELECT id, name, description, benefits, image, icon, price,
         price_amount, price_currency, sort_order, is_active, created_at
    FROM services`;

const priceAmountSchema = z.union([z.number(), z.string().trim().max(40)]).nullable().optional();
const currencySchema = z.enum(["UZS", "USD"]).nullable().optional();

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: text(2000).optional().default(""),
  benefits: z.array(text(120)).max(20).optional().default([]),
  image: mediaUrl,
  icon: text(80).nullable().optional(),
  price: text(120).nullable().optional(),
  priceAmount: priceAmountSchema,
  priceCurrency: currencySchema,
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
});

const updateSchema = createSchema.partial();

function resolvePricePair(amount: unknown, currency: unknown): { amount: number | null; currency: "UZS" | "USD" | null } {
  const hasAmount = amount !== undefined && amount !== null && amount !== "";
  const hasCurrency = currency !== undefined && currency !== null && currency !== "";
  if (hasAmount !== hasCurrency) {
    throw new ApiError(400, "Narx summasi va valyutasi birgalikda kiritilishi kerak", "PRICE_PAIR_REQUIRED");
  }
  if (!hasAmount) return { amount: null, currency: null };
  const normalized = normalizeCurrency(currency);
  return { amount: parseMoney(normalized, amount, { field: "Narx" }), currency: normalized };
}

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const rows = await db.prepare(`${SELECT_SERVICE} ORDER BY sort_order ASC, id ASC`).all<ServiceRow>();
    res.json(rows.map(toServiceDTO));
  }),
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req);
    const price = resolvePricePair(input.priceAmount, input.priceCurrency);
    const maxSort =
      (await db.prepare("SELECT coalesce(max(sort_order),0)::int AS m FROM services").get<{ m: number }>())?.m ?? 0;
    const inserted = await db
      .prepare(
        `INSERT INTO services (name, description, benefits, image, icon, price, price_amount, price_currency, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .one<{ id: number }>(
        input.name,
        input.description,
        JSON.stringify(input.benefits),
        input.image ?? null,
        input.icon ?? null,
        input.price ?? null,
        price.amount,
        price.currency,
        input.sortOrder ?? maxSort + 1,
        input.isActive ?? true,
      );
    const row = await db.prepare(`${SELECT_SERVICE} WHERE id = ?`).get<ServiceRow>(inserted.id);
    res.status(201).json(toServiceDTO(row!));
  }),
);

router.patch(
  "/reorder",
  asyncHandler(async (req, res) => {
    const input = parseBody(z.object({ ids: z.array(z.number().int().positive()).max(500) }), req);
    await db.transaction(async (tx) => {
      for (let index = 0; index < input.ids.length; index++) {
        await tx.prepare("UPDATE services SET sort_order = ? WHERE id = ?").run(index + 1, input.ids[index]);
      }
    });
    res.json({ ok: true });
  }),
);

router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const input = parseBody(updateSchema, req);
    const current = await db.prepare(`${SELECT_SERVICE} WHERE id = ?`).get<ServiceRow>(id);
    if (!current) throw new ApiError(404, "Xizmat topilmadi");

    const amountInput = input.priceAmount === undefined ? current.price_amount : input.priceAmount;
    const currencyInput = input.priceCurrency === undefined ? current.price_currency : input.priceCurrency;
    const price = resolvePricePair(amountInput, currencyInput);

    await db
      .prepare(
        `UPDATE services
            SET name = ?, description = ?, benefits = ?, image = ?, icon = ?, price = ?,
                price_amount = ?, price_currency = ?, sort_order = ?, is_active = ?
          WHERE id = ?`,
      )
      .run(
        input.name ?? current.name,
        input.description ?? current.description ?? "",
        JSON.stringify(input.benefits ?? (current.benefits ? JSON.parse(current.benefits) : [])),
        input.image === undefined ? current.image : input.image,
        input.icon === undefined ? current.icon : input.icon,
        input.price === undefined ? current.price : input.price,
        price.amount,
        price.currency,
        input.sortOrder ?? current.sort_order,
        input.isActive ?? current.is_active,
        id,
      );
    const row = await db.prepare(`${SELECT_SERVICE} WHERE id = ?`).get<ServiceRow>(id);
    res.json(toServiceDTO(row!));
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const current = await db.prepare(`${SELECT_SERVICE} WHERE id = ?`).get<ServiceRow>(id);
    if (!current) throw new ApiError(404, "Xizmat topilmadi");

    const logs = await db
      .prepare("SELECT count(*)::int AS count FROM work_logs WHERE lower(service_type) = lower(?)")
      .get<{ count: number }>(current.name);
    const debts = await db
      .prepare("SELECT count(*)::int AS count FROM debts WHERE lower(service) = lower(?)")
      .get<{ count: number }>(current.name);
    if ((logs?.count ?? 0) > 0 || (debts?.count ?? 0) > 0) {
      throw new ApiError(
        409,
        "Bu xizmat tarixda ishlatilgan. O'chirish o'rniga uni deaktivatsiya qiling.",
        "SERVICE_IN_USE",
      );
    }
    await db.prepare("DELETE FROM services WHERE id = ?").run(id);
    res.status(204).end();
  }),
);

export default router;
