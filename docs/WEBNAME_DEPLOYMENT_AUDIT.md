# Webname/cPanel deployment audit

## Result

The application is a monorepo and is **not deployable until Webname repairs the
Setup Node.js App account error** (`No such user: javohira`) and enables a
supported Node.js runtime. No server-wide installation is required or included.

## Current architecture

- `client/`: React 18, TypeScript, Vite 5, React Router 6, Tailwind, TanStack
  Query. `npm run build` emits static files to `client/dist`.
- `server/`: Express 4 TypeScript API. The actual entry point is
  `server/src/index.ts`; `server/src/app.ts` creates the Express application.
  cPanel's startup file is the root `app.js`, which launches the existing entry
  through the existing `tsx` package.
- `shared/`: type-only DTOs and permission types.
- Database: PostgreSQL via `pg`, not SQLite, MongoDB, or a file database.
  Migrations `001_init.sql` through `012_services_currency.sql` are tracked in
  `server/migrations/` and are applied idempotently with a PostgreSQL advisory
  lock.
- Authentication: JWT stored in an HttpOnly, SameSite cookie, with Bearer
  fallback; bcrypt password hashes, server-side sessions, role/permission
  checks, rate limiting, and production Secure cookies.
- Storage: local persistent directory (`UPLOADS_DIR`) or optional Cloudflare
  R2/S3. Uploads are MIME/size checked and use generated UUID names.
- No cron, worker, WebSocket, or in-process real-time service was found.
  Startup performs migrations, seed defaults, and expired-session pruning.

## API and security

Routes are mounted under `/api`: auth, public, media, private work images, and
admin modules. CORS is allow-list based (`CLIENT_ORIGIN`/`FRONTEND_URL`).
Production security headers, JSON limits, validation, rate limits, private
image authorization, and path traversal checks are retained.

## Hosting compatibility

The frontend is Apache-compatible static output. `client/public/.htaccess`
provides SPA fallback, cache headers, compression where enabled, and sensitive
file blocking.

The backend is compatible with cPanel's Node.js Application feature once it is
functional. It uses `process.env.PORT`, binds `0.0.0.0`, supports proxy mode via
`TRUST_PROXY`, and has graceful SIGINT/SIGTERM shutdown. `tsx` is a production
dependency because the repository intentionally keeps the existing
TypeScript-first runtime.

Recommended topology is:

1. `https://www.example.com`: `client/dist` on Apache.
2. `https://api.example.com`: cPanel Node.js app running `app.js`.
3. cPanel PostgreSQL database and a private upload/data directory outside the
   Git checkout.

Same-domain deployment is also supported if Webname configures Apache to proxy
`/api` and `/uploads` to the Node app. Do not add an Apache proxy rule unless
Webname confirms proxying is supported.

## Required changes made

- Added cPanel startup wrapper `app.js`.
- Made `tsx` production-installable and added `build:server`.
- Added `API_BASE_URL` and `FRONTEND_URL` handling.
- Bound the server to `0.0.0.0` and removed the localhost startup log.
- Made generated local media URLs work with a separate API hostname.
- Hardened local storage path containment.
- Added the frontend Apache configuration and deployment documents.

## Blockers and risks

- Current Node CLI is absent in SSH and Setup Node.js App reports the account
  error. Provider action is mandatory.
- The provider must confirm Node.js >=20, npm, outbound package installation,
  long-running application support, and the application port/proxy model.
- PostgreSQL credentials, database name, database host, and external upload
  path must be created in cPanel; none can be invented in Git.
- Existing local uploads must be copied separately; `.gitignore` deliberately
  excludes them.

## Final deployment architecture

Git checkout (source, migrations, lockfile) -> cPanel build (`npm ci`,
`npm run build`) -> Apache serves `client/dist`; cPanel Node app executes
`app.js` -> managed PostgreSQL through `DATABASE_URL`; upload/data directories
and database backups remain outside the release directory.
