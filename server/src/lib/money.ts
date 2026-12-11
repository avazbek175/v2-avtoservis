import type { Currency } from "@avtoservis/shared";
import { ApiError } from "./errors";

export const MAX_AMOUNT = 999_999_999_999.99;
export const CURRENCIES: Currency[] = ["UZS", "USD"];

export function normalizeCurrency(value: unknown, fallback: Currency = "UZS"): Currency {
  if (value === undefined || value === null || value === "") return fallback;
  const normalized = String(value).trim().toUpperCase();
  if (normalized === "UZS" || normalized === "USD") return normalized;
  throw new ApiError(400, "Valyuta faqat UZS yoki USD bo'lishi mumkin", "INVALID_CURRENCY");
}

interface MoneyOptions {
  /** reject zero amounts (payments) */
  positive?: boolean;
  field?: string;
}

/**
 * Currency-aware money parsing.
 * - UZS: integers only (no tiyin in practice) — "100.5" is rejected.
 * - USD: up to 2 decimals.
 * - No conversion between currencies ever happens.
 */
export function parseMoney(currency: Currency, value: unknown, options: MoneyOptions = {}): number {
  const field = options.field ?? "summa";
  if (value === null || value === undefined || value === "") {
    throw new ApiError(400, `${field} kiritilishi shart`, "INVALID_AMOUNT");
  }

  let amount: number;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw invalidAmount(field, currency);
    if (currency === "UZS") {
      if (!Number.isInteger(value)) throw invalidAmount(field, currency);
      amount = value;
    } else {
      amount = Math.round(value * 100) / 100;
    }
  } else {
    const raw = String(value).trim();
    const pattern = currency === "UZS" ? /^\d+$/ : /^\d+(\.\d{1,2})?$/;
    if (!pattern.test(raw)) throw invalidAmount(field, currency);
    amount = Number(raw);
  }

  if (!Number.isFinite(amount) || amount < 0) throw invalidAmount(field, currency);
  if (amount > MAX_AMOUNT) {
    throw new ApiError(400, `${field} ruxsat etilgan maksimal qiymatdan katta`, "AMOUNT_TOO_LARGE");
  }
  if (options.positive && amount <= 0) {
    throw new ApiError(400, `${field} noldan katta bo'lishi kerak`, "INVALID_AMOUNT");
  }
  return amount;
}

function invalidAmount(field: string, currency: Currency): ApiError {
  return new ApiError(
    400,
    currency === "UZS"
      ? `${field} butun so'mda kiritilishi kerak (masalan 150000)`
      : `${field} USD sifatida 2 xonagacha kasr bilan kiritilishi kerak`,
    "INVALID_AMOUNT",
  );
}

/** Inventory quantities: liters allow 3 decimals, pieces/sets/pairs are integers. */
export function parseQuantity(value: unknown, unit: string, options: { positive?: boolean; signed?: boolean } = {}): number {
  if (value === null || value === undefined || value === "") {
    throw new ApiError(400, "Miqdor kiritilishi shart", "INVALID_QUANTITY");
  }
  const raw = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(raw)) throw new ApiError(400, "Miqdor noto'g'ri kiritilgan", "INVALID_QUANTITY");
  const quantity = unit === "liter" ? Math.round(raw * 1000) / 1000 : Math.round(raw);
  if (unit !== "liter" && Math.abs(quantity - raw) > 1e-9) {
    throw new ApiError(400, "Bu o'lchov birligi uchun miqdor butun son bo'lishi kerak", "INVALID_QUANTITY");
  }
  if (Math.abs(quantity) > 1_000_000) throw new ApiError(400, "Miqdor juda katta", "INVALID_QUANTITY");
  if (!options.signed && quantity < 0) throw new ApiError(400, "Miqdor manfiy bo'lishi mumkin emas", "INVALID_QUANTITY");
  if (options.positive && quantity <= 0) throw new ApiError(400, "Miqdor noldan katta bo'lishi kerak", "INVALID_QUANTITY");
  return quantity;
}

export function moneySymbol(currency: Currency): string {
  return currency === "UZS" ? "so'm" : "$";
}

export function formatMoney(currency: Currency, amount: number): string {
  const formatted =
    currency === "UZS"
      ? new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(amount)
      : new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  return currency === "UZS" ? `${formatted} so'm` : `$${formatted}`;
}
