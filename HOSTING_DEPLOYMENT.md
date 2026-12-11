# Webspace.uz deployment procedure

Target:

```text
Domain:          https://javohirautoservis.uz
Repository:      /home/javohira/domains/javohirautoservis.uz/v2-avtoservis
Git bare repo:   /home/javohira/domains/javohirautoservis.uz/v2-avtoservis.git
Branch:          main
```

These instructions must not be executed against production until the provider
fixes Node.js Application Manager and a database/uploads backup is verified.

## 1. Provider prerequisites

Ask Webspace support to confirm:

- Node.js Application Manager works for account `javohira`.
- Node.js 20.x or newer and npm are enabled.
- Long-running Node applications are supported.
- The assigned application port is injected through `PORT`.
- Apache can route an API subdomain to the Node app, or supports a documented
  `/api` reverse proxy.
- PostgreSQL host, port, database, user, password and SSL requirement.
- The Node process can read/write private paths outside the Git checkout.

Docker, PM2, privileged package installation and system services are not
required by this deployment.

## 2. Update source and install dependencies

The repository is already cloned at the path above. After an approved GitHub
update:

```bash
cd /home/javohira/domains/javohirautoservis.uz/v2-avtoservis
git fetch origin main
git checkout main
git pull --ff-only origin main
npm ci
```

If the panel supplies a “Run NPM Install” action, it may be used instead.
Do not run a global npm/node installation.

## 3. Build the frontend

Recommended separate API subdomain:

```bash
printf 'VITE_API_BASE=https://api.javohirautoservis.uz\n' > client/.env.production
npm run build
```

Then copy the contents of:

```text
/home/javohira/domains/javohirautoservis.uz/v2-avtoservis/client/dist/
```

to the domain document root, normally:

```text
/home/javohira/domains/javohirautoservis.uz/public_html/
```

The `.htaccess` file must be copied too. It provides SPA refresh fallback,
static cache headers, compression where enabled, and sensitive-file blocking.

For a same-origin API proxy, set `VITE_API_BASE=` instead and obtain Webspace's
documented Apache-to-Node routing configuration first.

## 4. Create the Node.js application

In **Setup Node.js App**, use:

| Setting | Value |
|---|---|
| Node version | 20.x or newer |
| Environment | Production |
| Application root | `/home/javohira/domains/javohirautoservis.uz/v2-avtoservis` |
| Application URL | `https://api.javohirautoservis.uz` |
| Startup file | `app.js` |
| Startup command, if shown | `node app.js` |

Do not select `server.js`: that file is not part of this project.

## 5. Persistent directories

Create private directories outside the Git checkout, for example:

```text
/home/javohira/domains/javohirautoservis.uz/avtoservis-data
/home/javohira/domains/javohirautoservis.uz/avtoservis-uploads
```

Copy existing uploads into the uploads directory before switching traffic.
Set ownership/permissions using the panel's file manager or the hosting
support's documented method. The Node application user needs read/write access;
Apache only needs read access if uploads are served by Apache.

## 6. Environment variables

Configure variables in the Node application manager, not in Git:

```text
NODE_ENV=production
PORT=<value injected or assigned by Webspace>
DATABASE_URL=<Webspace PostgreSQL connection string>
DATABASE_SSL=<true or false after provider verification>
JWT_SECRET=<unique random secret>
DEBT_DELETE_PASS_KEY=<unique random secret>
SETUP_SECRET=<unique random setup secret>
CLIENT_ORIGIN=https://javohirautoservis.uz
FRONTEND_URL=https://javohirautoservis.uz
API_BASE_URL=https://api.javohirautoservis.uz
TRUST_PROXY=true
LOG_LEVEL=info
DB_POOL_MAX=5
DATA_DIR=/home/javohira/domains/javohirautoservis.uz/avtoservis-data
UPLOADS_DIR=/home/javohira/domains/javohirautoservis.uz/avtoservis-uploads
```

Generate secrets outside the repository, for example with
`openssl rand -hex 32`. Never use values from `.env.example`.

## 7. Safe database initialization

First take a named `pg_dump` backup. If the target database is empty, run:

```bash
npm run db:migrate
```

Do not run `db:seed` or `setup` against an existing populated database without
reviewing the command's expected effect. The normal application startup has an
existing readiness/seed path; migration safety requirements are in
`HOSTING_MIGRATION_SAFETY.md`.

## 8. Start and verify

Use **Restart Application** in the panel after environment changes. Verify:

```bash
curl -f https://api.javohirautoservis.uz/api/health
```

Expected response:

```json
{"status":"ok"}
```

Then test login, admin permissions, CRUD, exports, uploads, private work-image
authorization, and direct refresh of `/admin` and nested routes. Check panel
logs for startup/database failures. Keep the old deployment available until
acceptance is complete.
