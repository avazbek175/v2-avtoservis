# AvtoServis V2 — Webspace.uz hosting audit

Audit target: `https://javohirautoservis.uz` on Webspace.uz Arsenal/cPanel.
Repository branch: `main`.

## 1. Architecture

This is an npm-workspaces monorepo:

```text
/
├── client/                 React 18 + Vite + TypeScript + Tailwind SPA
│   ├── src/
│   ├── public/.htaccess    Apache SPA/security/cache rules
│   └── dist/               generated production static files
├── server/                 Express API and PostgreSQL access
│   ├── src/index.ts        actual TypeScript server entry point
│   ├── src/app.ts          Express app factory and route mounting
│   ├── src/modules/        auth, public, admin and business routes
│   ├── src/db/             pool, SQL helper, readiness, migrations, seed
│   ├── src/lib/storage.ts  local/R2 upload abstraction
│   ├── migrations/         001–012 tracked PostgreSQL migrations
│   └── tests/              Vitest + embedded PostgreSQL integration tests
├── shared/                 DTOs, roles, permissions and shared TypeScript types
├── app.js                  cPanel startup wrapper
├── package.json            workspace scripts
└── package-lock.json       locked dependency graph
```

Runtime flow:

```text
Browser → Apache/static client → /api → Node/Express → PostgreSQL
                                      └→ persistent uploads or R2
```

Recommended Webspace topology is the main domain for the frontend and an API
subdomain such as `api.javohirautoservis.uz` for the Node application. A
same-domain `/api` reverse proxy is valid only if Webspace confirms that its
Apache integration supports it.

## 2. Startup and build flow

The actual backend entry point is `server/src/index.ts`, not `server.js`.
`app.js` is only the cPanel startup file. It starts the existing TypeScript
entry using the existing `tsx` dependency:

```text
cPanel → node app.js → tsx → server/src/index.ts → Express listen(PORT)
```

The server binds `0.0.0.0`, uses the hosting-provided `PORT`, starts graceful
shutdown handlers, and triggers the existing database readiness process.

Frontend build:

```bash
npm ci
npm run build
```

This runs the client type check and Vite build. Static output is
`client/dist/`. Backend type checking is available through
`npm run build:server` or `npm run typecheck`.

Node.js >=20 is required by the root package. The project was locally verified
with the repository's installed Node/npm toolchain; Webspace's actual Node
version must still be confirmed in Node.js Application Manager.

## 3. Backend routes and features

Express mounts:

- `/api/health` — liveness endpoint without database dependency
- `/api/auth` — setup, login, logout, current user, password/session actions
- `/api/public` — public settings, services and worklog content
- `/api/media` — public media access
- `/api/workimages` — authorized private work-image access
- `/api/admin` — dashboard, users, applications, services, settings, media,
  worklogs, debts, expenses, inventory, audit and exports
- `/uploads` — public local upload objects; private work objects are blocked

Middleware includes CORS allow-listing, JSON size limits, cookies, security
headers, readiness gating, authentication/authorization, validation, rate
limits, and centralized error handling. No WebSocket, cron, queue worker, or
background daemon was found.

## 4. Database and migration flow

The application uses PostgreSQL through `pg`; it does not use SQLite or MongoDB.
The schema includes users/sessions, applications, settings, services, media,
work logs/images/materials, debts/payments/audits, expenses/payments/audits,
and inventory products/movements/materials/audits.

At readiness, the application:

1. Acquires a PostgreSQL advisory lock.
2. Creates `schema_migrations` if absent.
3. Applies only migration files not recorded there.
4. Seeds default services through the existing idempotent seed logic.
5. Prunes expired sessions.

Do not point this process at a populated production database until a verified
backup exists and every pending migration has been reviewed.

## 5. Authentication and authorization

- bcrypt password verification
- JWT session token
- HttpOnly, SameSite=Lax cookie
- Secure cookie in production
- Bearer-token fallback
- server-side session records and revocation
- `super_admin` and `master` roles
- permission scopes and ownership checks
- login/pass-key rate limits

Existing authentication and admin behavior is retained.

## 6. File storage

Multer accepts JPG, PNG, WEBP and AVIF images. Public files are stored under
`services`, `oils`, `promotions` and `gallery`; work images use a private
`work` prefix. Limits are 6 MB for general uploads and 5 MB for work images.
Generated UUID names prevent user-controlled path names.

Local storage is persistent only when `UPLOADS_DIR` points outside the
deployment checkout. Cloudflare R2/S3 is optional, not required.

## 7. Environment and external services

Required production values:

```text
NODE_ENV
PORT
DATABASE_URL
DATABASE_SSL
JWT_SECRET
DEBT_DELETE_PASS_KEY
SETUP_SECRET
CLIENT_ORIGIN
FRONTEND_URL
API_BASE_URL
DATA_DIR
UPLOADS_DIR
```

Optional values include pool/retry tuning, `REDIS_URL`, `LOG_LEVEL`, and R2/S3
credentials. Redis is only an optional shared rate-limit store. No external
service credentials are committed or required by the source tree.

## 8. Compatibility findings

Compatible after provider enablement:

- Apache static React frontend
- cPanel Node.js Application Manager
- managed PostgreSQL
- persistent filesystem uploads
- optional Redis and R2
- GitHub SSH checkout

Provider blockers:

1. Node.js Application Manager previously returned `No such user: javohira`.
2. Node/npm were previously unavailable in the SSH terminal.
3. Actual Node version, assigned application port, Apache proxy capability,
   PostgreSQL host/SSL mode, and writable path permissions remain unverified.

Therefore deployment is prepared but not claimed complete.
