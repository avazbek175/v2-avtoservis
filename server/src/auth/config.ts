import { env } from "../config/env";

/**
 * Boot-time production sanity checks. Hard requirements (JWT_SECRET,
 * DEBT_DELETE_PASS_KEY) are already enforced by env validation.
 */
export function assertProductionConfig(): void {
  if (!env.isProd) return;
  if (!env.CLIENT_ORIGIN || env.CLIENT_ORIGIN.includes("localhost")) {
    console.warn(
      "[config] CLIENT_ORIGIN hali localhost. Production domenini CLIENT_ORIGIN ga qo'shmasangiz brauzer so'rovlari CORS tomonidan rad etiladi.",
    );
  }
  if (!env.SETUP_SECRET) {
    console.warn("[config] SETUP_SECRET yo'q: yangi tizimni birinchi marta sozlash bloklangan.");
  }
}
