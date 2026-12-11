import type { Currency } from "@avtoservis/shared";

function group(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** Format an amount without any currency conversion. UZS is whole, USD has cents. */
export function formatMoney(amount: number | string | null | undefined, currency: Currency = "UZS"): string {
  const value = Number(amount ?? 0);
  if (!Number.isFinite(value)) return "0";
  if (currency === "USD") {
    const fixed = value.toFixed(2);
    const [intPart = "0", decimals = "00"] = fixed.split(".");
    return `${group(intPart)}.${decimals}`;
  }
  const rounded = Math.round(value);
  return group(String(rounded));
}

export function currencySuffix(currency: Currency): string {
  return currency === "USD" ? "$" : "so'm";
}

export function formatPrice(amount: number | string | null | undefined, currency: Currency = "UZS"): string {
  return `${formatMoney(amount, currency)} ${currencySuffix(currency)}`;
}

export function numberValue(value: string): number {
  const normalized = value.replace(/\s/g, "").replace(",", ".");
  return Number(normalized);
}

/** Parse a human-typed money input into a valid value for the API. */
export function parseMoneyInput(value: string, currency: Currency): number | string {
  const normalized = value.replace(/\s/g, "").replace(",", ".").trim();
  if (!normalized) return "";
  const number = Number(normalized);
  if (!Number.isFinite(number)) return value;
  if (currency === "UZS") return Math.round(number);
  return Math.round(number * 100) / 100;
}
