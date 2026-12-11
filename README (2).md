# AvtoServis v2

Avtoservis boshqaruv tizimining to‘liq qayta yozilgan (v2) versiyasi: ommaviy sayt, admin panel, ish yozuvlari, qarzlar, xarajatlar, ombor va audit — bitta monorepo ichida.

- **Backend:** Node.js + Express 4 + PostgreSQL (`pg`), zod validatsiya, JWT sessiyalari
- **Frontend:** React 18 + Vite 5 + TypeScript + Tailwind CSS + TanStack Query
- **Umumiy:** TypeScript 5.9, npm workspaces (`shared` / `server` / `client`)

Asosiy tamoyil: **ma’lumot yaxlitligi tezlik va UX’dan ustun**. Pul, qoldiq va tarix faqat belgilangan yo‘llar orqali o‘zgaradi; audit yozuvlari o‘chirilmaydi.

---

## Tez boshlash (lokal)

Talablar: **Node.js ≥ 20**, **PostgreSQL ≥ 14** (yoki Docker).

```bash
# 1. Bog'liqliklarni o'rnatish
npm install

# 2. Muhit faylini tayyorlash
cp .env.example .env
#   .env ichida DATABASE_URL ni to'ldiring va JWT_SECRET / DEBT_DELETE_PASS_KEY ni belgilang

# 3. Migratsiyalar va boshlang'ich kontent
npm run db:migrate
npm run db:seed

# 4. Birinchi super adminni yaratish (interaktiv)
npm run setup

# 5. Ishga tushirish (API :4000, Vite :5173)
npm run dev
```

Ommaviy sayt: <http://localhost:5173> · Admin: <http://localhost:5173/admin>

> `npm run setup` o‘rniga birinchi marta `/admin/setup` sahifasidan ham foydalanish mumkin. Production’da `SETUP_SECRET` majburiy.

### Docker bilan

```bash
docker compose up -d --build
# http://localhost:4000
```

Compose PostgreSQL, migratsiyalarni avtomatik bajaradi va `server/uploads` hamda DB ma’lumotlarini volume’da saqlaydi. Birinchi ishga tushishdan oldin `docker-compose.yml` ichidagi `JWT_SECRET`, `DEBT_DELETE_PASS_KEY`, `SETUP_SECRET` qiymatlarini almashtiring.

---

## Skriptlar

| Buyruq | Tavsif |
| --- | --- |
| `npm run dev` | API (`tsx watch`) + Vite dev serverni birga ishga tushiradi |
| `npm run build` | Client’ni typecheck qilib, `client/dist` ga yig‘adi |
| `npm start` | API’ni ishga tushiradi (production’da `client/dist` ni ham beradi) |
| `npm test` | Server testlari (embedded PostgreSQL, supertest) |
| `npm run typecheck` | Server + client TypeScript tekshiruvi |
| `npm run db:migrate` | Migratsiyalarni qo‘llash |
| `npm run db:seed` | Standart sozlamalar/xizmatlarni qo‘shish (idempotent) |
| `npm run setup` | Birinchi super adminni CLI orqali yaratish |

Alohida workspace buyruqlari: `npm run <script> -w @avtoservis/server` yoki `-w @avtoservis/client`.

---

## Muhit o‘zgaruvchilari

To‘liq ro‘yxat: [`.env.example`](./.env.example). `server/.env` yoki ildizdagi `.env` o‘qiladi (process env ustuvor).

| O‘zgaruvchi | Majburiy | Tavsif |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | PostgreSQL ulanish satri |
| `NODE_ENV` | — | `development` \| `test` \| `production` |
| `PORT` | — | API porti (default `4000`) |
| `JWT_SECRET` | production | ≥16 belgi; production’da majburiy |
| `DEBT_DELETE_PASS_KEY` | production | Arxivlash/purge uchun maxfiy kalit |
| `SETUP_SECRET` | production tavsiya | Birinchi admin yaratishni himoyalaydi |
| `CLIENT_ORIGIN` | — | CORS origin(lar), vergul bilan |
| `DATABASE_SSL` | — | `auto` \| `true` \| `false` |
| `REDIS_URL` | — | Rate limit uchun Redis; bo‘lmasa xotira ishlatiladi |
| `DATA_DIR` / `UPLOADS_DIR` | — | Fayl saqlash joylari |
| `R2_*` | — | Cloudflare R2 / S3-mos obyekt saqlash (ixtiyoriy) |
| `LOG_LEVEL` | — | `debug` \| `info` \| `warn` \| `error` |

Production’da `JWT_SECRET` va `DEBT_DELETE_PASS_KEY` bo‘lmasa server ataylab ishga tushmaydi (fail-fast).

---

## Funksiyalar

**Ommaviy sayt** — bosh sahifa (hero/about/aloqa sozlamalardan), xizmatlar katalogi, ishlar galereyasi (faqat `is_public` va `Tugallangan`), usta bo‘lish uchun ariza.

**Admin panel**
- Boshqaruv paneli: yig‘ma statistika, valyutalar bo‘yicha ajratilgan qarz/xarajat, kam qoldiq
- Ish yozuvlari: mijoz/avtomobil, xizmat turi, narx, materiallar, rasmlar, ommaviylik
- Qarzlar: to‘lovlar, “to‘landi” belgisi, arxivlash, purge, CSV/XLSX eksport
- Xarajatlar: to‘lovlar, to‘lovni bekor qilish (void), arxivlash, eksport
- Ombor: mahsulotlar, kirim/sarf/tuzatish, harakatlar jurnali, audit, kam qoldiq, eksport
- Foydalanuvchilar va ustalar ruxsatlari (scope-based)
- Ariza ko‘rib chiqish (tasdiqlashda foydalanuvchi yaratiladi)
- Sozlamalar: sayt/hero/about/aloqa/dizayn/footer + ish galereyasi
- Media kutubxonasi, audit jurnali, profil/parol

**Xavfsizlik**
- HttpOnly cookie (`avtoservis_token`) + mobil uchun bearer token
- Login va pass-key uchun rate limit (Redis yoki xotira)
- Parol o‘zgarsa barcha sessiyalar bekor qilinadi
- Private ish rasmlari `/api/workimages/:filename` orqali ruxsat bilan beriladi
- `helmet`-uslubidagi xavfsizlik headerlari, qat’iy CORS, CSV injection himoyasi

---

## Loyiha tuzilishi

```
v2-avtoservis/
├─ shared/          # API kontraktlari (faqat tiplar)
├─ server/
│  ├─ migrations/   # 001–012 SQL migratsiyalar
│  ├─ src/
│  │  ├─ auth/      # JWT, sessiyalar, middleware
│  │  ├─ config/    # env validatsiyasi
│  │  ├─ db/        # pool, sql helper, migrate/seed/ready
│  │  ├─ lib/       # pul, ombor ledger, storage, settings, passkey
│  │  ├─ middleware/# CORS, xato, rate limit, zod
│  │  ├─ modules/   # domen modullari (routes)
│  │  └─ routes/    # admin router yig‘indisi
│  └─ tests/        # vitest + embedded PostgreSQL
├─ client/
│  └─ src/
│     ├─ components/# UI kit va umumiy komponentlar
│     ├─ lib/       # api, auth, query, format, money
│     └─ pages/     # public/ va admin/ sahifalari
├─ docs/            # arxitektura va OpenAPI
└─ docker-compose.yml
```

Batafsil: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) · API: [`docs/openapi.yaml`](./docs/openapi.yaml)

---

## Testlar

```bash
npm test
```

Testlar `embedded-postgres` orqali vaqtinchalik PostgreSQL ko‘taradi — lokal PG yoki Docker shart emas. Qamrov: autentifikatsiya, ish materiallari + ombor harakati (bitta tranzaksiya), qarz to‘lovi/arxiv, xarajat void, ombor adjust/consume. Testlar bitta bazani bo‘lishadi va ketma-ket ishlaydi.

---

## Ishlab chiqarish (production) eslatmalari

1. `NODE_ENV=production`, kuchli `JWT_SECRET`, `DEBT_DELETE_PASS_KEY`, `SETUP_SECRET` o‘rnating.
2. `npm ci && npm run build` → `npm start` (yoki Docker image).
3. HTTPS orqasida ishlating va `TRUST_PROXY=true` qo‘ying (reverse proxy bo‘lsa).
4. `CLIENT_ORIGIN` ni haqiqiy domenga moslang.
5. `server/uploads` (yoki R2) va PostgreSQL uchun zaxira (backup) sozlang.
6. Migratsiyalar startupda idempotent tarzda qo‘llanadi; baribir deploy oldidan `npm run db:migrate` bilan tekshirish tavsiya etiladi.
