import type { Currency, MovementType, ProductType, ProductUnit } from "@avtoservis/shared";
import type { DbApi } from "../db";
import { ApiError } from "./errors";
import { parseMoney } from "./money";

export interface ProductRow {
  id: number;
  name: string;
  type: ProductType;
  brand: string | null;
  viscosity: string | null;
  unit: ProductUnit;
  package_size: string | null;
  current_quantity: number;
  minimum_quantity: number;
  cost_price: number;
  markup_amount: number;
  currency: Currency;
  articul: string | null;
  compatible_car: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MovementRow {
  id: number;
  product_id: number | null;
  product_name: string;
  product_type: string;
  product_unit: string;
  movement_type: MovementType;
  quantity: number;
  before_quantity: number;
  after_quantity: number;
  reference_type: string | null;
  reference_id: number | null;
  admin_id: number | null;
  note: string;
  created_at: string;
}

export interface InsertMovementInput {
  productId: number;
  /** signed quantity: purchase +, consumption -, adjustment +/- */
  quantity: number;
  movementType: MovementType;
  referenceType?: string | null;
  referenceId?: number | null;
  adminId: number | null;
  note?: string;
  /** optional cost update (stock-in) */
  unitCost?: unknown;
  currency?: Currency | null;
}

export function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function assertUnitQuantity(quantity: number, unit: ProductUnit): void {
  if (unit !== "liter" && !Number.isInteger(quantity)) {
    throw new ApiError(400, "Bu o'lchov birligi uchun miqdor butun son bo'lishi kerak", "INVALID_QUANTITY");
  }
}

/**
 * The ONLY way stock changes. Acquires a row lock, computes before/after and
 * writes an append-only ledger movement inside the caller's transaction.
 */
export async function insertMovement(
  tx: DbApi,
  input: InsertMovementInput,
): Promise<{ movement: MovementRow; product: ProductRow }> {
  const product = await tx
    .prepare("SELECT * FROM inventory_products WHERE id = ? FOR UPDATE")
    .get<ProductRow>(input.productId);
  if (!product) throw new ApiError(404, "Mahsulot topilmadi", "PRODUCT_NOT_FOUND");
  if (!input.quantity) throw new ApiError(400, "Miqdor noldan farq qilishi kerak", "INVALID_QUANTITY");

  const before = roundQuantity(Number(product.current_quantity));
  const after = roundQuantity(before + input.quantity);
  if (after < 0) {
    throw new ApiError(
      409,
      `Omborda yetarli qoldiq yo'q: mavjud ${before} ${product.unit}`,
      "INSUFFICIENT_STOCK",
    );
  }

  let costPrice = Number(product.cost_price);
  let currency = product.currency;
  if (input.unitCost !== undefined && input.unitCost !== null && input.unitCost !== "") {
    currency = (input.currency ?? product.currency) as Currency;
    costPrice = parseMoney(currency, input.unitCost, { field: "Tannarx" });
  }

  await tx
    .prepare(
      `UPDATE inventory_products
          SET current_quantity = ?, cost_price = ?, currency = ?, updated_at = to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD HH24:MI:SS')
        WHERE id = ?`,
    )
    .run(after, costPrice, currency, product.id);

  const referenceType = input.referenceType ?? null;
  const referenceId = input.referenceId ?? null;
  if ((referenceType === null) !== (referenceId === null)) {
    throw new ApiError(500, "Movement reference pair must be complete");
  }

  const movement = await tx
    .prepare(
      `INSERT INTO inventory_movements
         (product_id, product_name, product_type, product_unit, movement_type, quantity,
          before_quantity, after_quantity, reference_type, reference_id, admin_id, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .one<MovementRow>(
      product.id,
      product.name,
      product.type,
      product.unit,
      input.movementType,
      roundQuantity(input.quantity),
      before,
      after,
      referenceType,
      referenceId,
      input.adminId,
      input.note?.trim() ?? "",
    );

  return { movement, product: { ...product, current_quantity: after, cost_price: costPrice, currency } };
}
