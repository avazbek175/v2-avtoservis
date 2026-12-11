# AvtoServis v2 — arxitektura

Ushbu hujjat v2 tizimining tuzilishi, qatlamlari, ma’lumot yaxlitligi qoidalari va muhim texnik qarorlarini tushuntiradi.

## 1. Umumiy ko‘rinish

```
Brauzer / mobil
      │  HTTPS (JSON, cookie yoki bearer)
      ▼
Express app  ──►  middleware: CORS → JSON → cookie → security headers → readiness → auth → zod
      │
      ├─ /api/auth/*       autentifikatsiya, setup, ariza
      ├─ /api/public/*     ommaviy sozlamalar, xizmatlar, ishlar
      ├─ /api/media/*      ommaviy fayllar
      ├─ /api/workimages/* private ish rasmlari (ruxsat bilan)
      └─ /api/admin/*      admin modullari (JWT + permission)
      │
      ▼
PostgreSQL  ◄──  db/sql helper (pool + transaction)
```

Frontend — Vite SPA. Production’da Express `client/dist` ni statik beradi va barcha noma’lum GET yo‘llarini `index.html` ga qaytaradi (SPA fallback). Dev rejimida Vite `/api` va `/uploads` ni `:4000` ga proxy qiladi.

## 2. Monorepo qatlamlari

| Paket | Vazifa | Muhim qoida |
| --- | --- | --- |
| `shared` | API DTO tiplari, `PERMISSIONS`, valyuta/status turlari | Faqat `import type`; runtime kod yo‘q |
| `server` | Biznes logika, validatsiya, DB, fayllar | HTTP qatlami yupqa; invariantlar servis/tranzaksiya ichida |
| `client` | UI, sahifalar, API klienti | Server haqiqat manbai; pul/valyuta hisobini takrorlamaydi |

Server moduli odatda `modules/<domen>/<domen>.routes.ts` ko‘rinishida. Marshrutlar:
1. `parseQuery` / `parseBody` bilan zod sxemasidan o‘tkazadi;
2. `db.transaction(...)` ichida biznes qoidalarni bajaradi;
3. DTO qaytaradi (`lib/dto.ts` yoki modul ichidagi `toX`).

Xatolar `ApiError(status, message, code)` orqali tashlanadi va markaziy `errorHandler` ularni yagona formatga aylantiradi:

```json
{ "error": "Inson o‘qiydigan xabar", "code": "MACHINE_CODE", "details": {} }
```

## 3. Ma’lumotlar bazasi va migratsiyalar

- `server/migrations/001…012` — v1 sxemasini takrorlaydigan idempotent SQL.
- Startupda `ensureReady()` migratsiya va seed’ni **bir marta** bajaradi; parallel instanslar PostgreSQL advisory lock (`728411905517`) bilan himoyalanadi. Seed alohida lock (`728411905518`) ishlatadi.
- Barcha API yo‘llari (health’dan tashqari) `ensureReady()` tugamaguncha `503 DB_NOT_READY` qaytaradi.
- Vaqtlar `TEXT` ko‘rinishida `YYYY-MM-DD HH24:MI:SS` (UTC) saqlanadi — v1 bilan moslik uchun.
- Pul `NUMERIC(14,2)`. UZS butun so‘mda, USD 2 kasr bilan. **Valyutalar hech qachon aralashtirilmaydi.**

### Asosiy jadvallar

| Domen | Jadvallar |
| --- | --- |
| Auth | `users`, `user_sessions`, `master_applications` |
| Kontent | `settings` (key/value JSONB), `services`, `media` |
| Ish | `work_logs`, `work_log_images`, `service_materials` |
| Qarz | `debts`, `debt_payments`, `debt_audit_logs` |
| Xarajat | `expenses`, `expense_payments`, `expense_audit_logs` |
| Ombor | `inventory_products`, `inventory_movements`, `inventory_audit_logs` |

`*_audit_logs` faqat `INSERT` uchun ishlatiladi. Yozuv o‘chirilganda ham audit va snapshot maydonlari saqlanadi.

## 4. Ma’lumot yaxlitligi invariantlari

Quyidagilar **majburiy** va testlar bilan qoplanadi:

### 4.1 Ombor faqat ledger orqali
`inventory_products.current_quantity` ga to‘g‘ridan-to‘g‘ri yozib bo‘lmaydi. Har qanday o‘zgarish `inventory_movements` yozuvi bilan bir tranzaksiyada bo‘ladi (`lib/inventory-ledger.ts`):

- `insertMovement()` qatorni `FOR UPDATE` bilan qulflaydi, `before_quantity`/`after_quantity` ni yozadi va qoldiqni yangilaydi.
- Manfiy qoldiq rad etiladi (`INSUFFICIENT_STOCK`).
- Mahsulot valyutasi harakat tarixi mavjud bo‘lsa o‘zgartirilmaydi (`CURRENCY_LOCKED`).
- `PATCH /products/:id` da `currentQuantity`/`initialQuantity` yuborilsa `STOCK_EDIT_FORBIDDEN`.

### 4.2 Ish materiallari + ombor — atomar
Ish yozuvi yaratish/tahrirlashda `materials` va ombor sarfi **bitta tranzaksiyada**:
- Avvalgi materiallar “adjustment” bilan qaytariladi, keyin yangilari “consumption” sifatida chiqim qilinadi.
- Material yozuvida `product_name`, `product_type`, `product_unit` snapshot qilinadi — mahsulot keyin o‘chirilsa ham tarix o‘qiladi.
- O‘chirishda materiallar omborga qaytariladi.
- Materiallar va `isPublic` faqat super admin tomonidan boshqariladi.

### 4.3 Qarz / xarajat to‘lovlari
- `paid_amount`, `remaining_amount`, `status` faqat to‘lov qo‘shish, “to‘landi” belgilash yoki void orqali qayta hisoblanadi (`recomputeDebt` / `recomputeExpense`).
- Ortiqcha to‘lov (`OVERPAYMENT`), valyuta nomuvofiqligi (`CURRENCY_MISMATCH`), to‘langan summadan kichik jami (`TOTAL_BELOW_PAID`) rad etiladi.
- Xarajat to‘lovi **o‘chirilmaydi**, `voided_at/voided_by/void_reason` bilan bekor qilinadi; qayta hisoblashda void qilinganlar hisobga olinmaydi.
- Arxivlash faqat qoldiq 0 bo‘lsa; arxivlangan yozuvni tahrirlash/to‘lash mumkin emas.

### 4.4 Arxivlash va purge
- `DELETE /api/admin/debts|expenses/:id` — soft archive (`deleted_at`), pass-key talab qiladi.
- `POST /api/admin/debts/:id/purge` — faqat super admin va to‘lov tarixi bo‘lmasa; audit yozuvi snapshot bilan qoladi.
- Pass-key `X-Debt-Pass-Key` header’i yoki body’dagi `pass_key` orqali. Yo‘q va noto‘g‘ri kalit bir xil `403 INVALID_PASS_KEY` qaytaradi; urinishlar sessiya+IP bo‘yicha rate limitlanadi.

### 4.5 Nomlangan kataloglar
Ish yozuvidagi `serviceType` va qarzdagi `service` faol `services.name` bilan mos bo‘lishi shart (`INVALID_SERVICE_TYPE`). Tarixda ishlatilgan xizmatni o‘chirib bo‘lmaydi — deaktivatsiya qilinadi (`SERVICE_IN_USE`).

## 5. Pul modeli

`server/src/lib/money.ts`:
- `normalizeCurrency()` — default UZS; faqat `UZS`/`USD`.
- `parseMoney(currency, value)` — string/number, valyutaga qarab yaxlitlash, manfiy/ortiqcha chegaralar.
- `parseQuantity()` — birlikka qarab (litr 3 kasr, dona butun) va manfiy qoldiqni bloklaydi.

Statistikalar har doim valyuta bo‘yicha alohida qaytariladi (`CurrencyTotals`). v1 dagi “UZS va USD ni qo‘shib yuborish” xatosi takrorlanmaydi.

## 6. Autentifikatsiya va ruxsatlar

- Login `bcrypt.compare` (muvaffaqiyatsizlikda ham dummy hash — timing hujumiga qarshi).
- JWT `avtoservis_token` cookie’da (HttpOnly, SameSite=Lax, production’da Secure) yoki `Authorization: Bearer`.
- Har bir token `user_sessions` jadvalida; logout/parol o‘zgarishi/deaktivatsiya sessiyalarni bekor qiladi.
- Rollar: `super_admin` (hammasi) va `master` (scope’lar: `worklogs`, `debts`, `settings`, `media`, `services`).
- `requireSuperAdmin` — foydalanuvchilar, arizalar, xarajatlar, ombor, ops.
- Master faqat o‘z ish yozuvlarini ko‘radi/tahrirlaydi; auditda faqat `debt` manbasini o‘qiy oladi.

Rate limit (`middleware/rateLimit.ts`): login (username + IP) va pass-key (sessiya + IP). Store interfeysi Redis (`REDIS_URL`) yoki jarayon ichidagi xotira; Redis ishlamasa avtomatik xotiraga qaytadi.

## 7. Fayllar

- Public (logo, xizmat rasmlari, galereya) `services|oils|promotions|gallery` prefikslari ostida, `/api/media/:filename` orqali.
- Private ish rasmlari `work` prefiksida, `GET /api/workimages/:filename` faqat egasi yoki super admin (yoki `is_public` + `Tugallangan`) uchun.
- `/uploads/work/*` statik yo‘li ataylab bloklangan.
- R2/S3 sozlansa `saveFile/streamObject/deleteStoredFile` avtomatik obyekt saqlashga o‘tadi; aks holda lokal disk (`UPLOADS_DIR`).
- Yuklashlar MIME bo‘yicha cheklangan (JPG/PNG/WEBP/AVIF), hajmi 6 MB (ish rasmlari 5 MB).

## 8. Frontend arxitekturasi

- **Routing:** React Router 6; barcha admin sahifalari `React.lazy` bilan code-split qilingan.
- **Ma’lumot:** TanStack Query — keshlash, invalidatsiya, loading/error holatlari. Qidiruv `useDebounced` bilan kechiktiriladi.
- **Auth:** `AuthProvider` `/api/auth/me` ni tekshiradi; 401 bo‘lsa token tozalanadi va `avtoservis:unauthorized` event yuboriladi.
- **Dizayn tokenlari:** `public/settings` orqali `--c-primary`, `--c-secondary`, `--font-sans`, `--radius` CSS o‘zgaruvchilari yangilanadi. Tailwind ranglari shu o‘zgaruvchilarga bog‘langan.
- **UX:** mobil uchun mos jadvallar, skeleton/empty/error holatlari, rasm preview, toast, tasdiqlash oynalari, pass-key dialogi.
- **Pul:** yagona `MoneyInput` va `formatMoney` — serverdan kelgan `number` qiymatlar, valyuta belgisi bilan.

## 9. Xatolar va validatsiya

- Har bir endpoint zod sxemasi orqali; noto‘g‘ri so‘rov `400 VALIDATION_ERROR` + `details`.
- `apiNotFound` `/api/*` uchun `404 NOT_FOUND`.
- `errorHandler` stack’ni faqat dev’da qaytaradi; production’da generic `500`.
- Foydalanuvchiga ko‘rinadigan matnlar o‘zbek tilida.

## 10. Testlash strategiyasi

`server/tests/global-setup.ts` embedded PostgreSQL’ni bir marta ko‘taradi va ulanish ma’lumotini `server/tests/.pg.json` ga yozadi. `fileParallelism: false` — testlar ketma-ket, bitta bazada. Har bir suite kerakli jadvallarni tozalaydi/seed qiladi. `supertest` orqali HTTP darajasida tekshiriladi:

- auth: login/logout/me, noto‘g‘ri parol, setup
- inventory: stock-in/consume/adjust, manfiy qoldiq, to‘g‘ridan-to‘g‘ri tahrirlashni bloklash
- worklogs: materiallar + ombor atomarligi, qaytarish
- debts: to‘lov, ortiqcha to‘lov, arxiv, purge shartlari
- expenses: void, qayta hisoblash, arxiv

## 11. Muhim qarorlar va kelishuvlar

| Mavzu | Qaror | Sabab |
| --- | --- | --- |
| Server runtime | `tsx` (emit yo‘q) | tez iteratsiya; typecheck alohida |
| DB testlari | embedded PostgreSQL | CI/lokalda Docker talab qilmaslik |
| Pul | valyuta bo‘yicha alohida | moliyaviy aniqlik |
| Ombor o‘chirish | faqat qoldiq 0 bo‘lsa hard delete; aks holda arxiv | tarix va snapshot saqlanadi |
| Qarz purge | faqat to‘lovsiz va super admin | moliyaviy tarixni himoya |
| Settings | default + saqlangan qiymatlar merge | v1 “bo‘sh settings” xatosini tuzatish |
| Media | public/private prefixlar | ish rasmlari maxfiyligi |

## 12. Kelajakdagi ishlar (ixtiyoriy)

- Vercel/serverless deploy varianti
- Redis sessiyalar va kengaytirilgan rate limit metrikalari
- PDF hisobotlar va ko‘p tilli interfeys
- Ombor uchun partiya (batch) va tannarx usullari (FIFO)
