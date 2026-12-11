# Webname deployment checklist

## Provider prerequisites

- [ ] Webname fixed `No such user: javohira` in Setup Node.js App.
- [ ] Node.js 20+ and npm are enabled for this cPanel account.
- [ ] Webname confirmed long-running Node apps, Apache routing, assigned port,
      and whether `/api` proxying or an API subdomain is required.
- [ ] PostgreSQL database/user/host/SSL details supplied.
- [ ] HTTPS certificates enabled for the frontend and API host.

## Pre-deployment

- [ ] Review `WEBNAME_DEPLOYMENT_AUDIT.md`, `FRONTEND_DEPLOYMENT.md`, and
      `GIT_DEPLOYMENT.md`.
- [ ] Confirm `package-lock.json` is committed and `node_modules`, `dist`,
      `.env`, local data, and uploads remain ignored.
- [ ] Take and verify a timestamped PostgreSQL custom-format backup.
- [ ] Take and verify a persistent uploads backup.
- [ ] Create private absolute `DATA_DIR` and `UPLOADS_DIR` with application
      read/write permissions.

## cPanel values

- [ ] Application root: `/home/CPANEL_USER/avtoservis`
- [ ] Startup file: `app.js`
- [ ] Node mode: `Production`
- [ ] `NODE_ENV=production`
- [ ] `TRUST_PROXY=true` when behind Apache
- [ ] `FRONTEND_URL` and `CLIENT_ORIGIN` equal the exact HTTPS browser origin
- [ ] `API_BASE_URL` equals the API origin, or is empty for a confirmed
      same-origin proxy
- [ ] `DATABASE_URL`, `JWT_SECRET`, `DEBT_DELETE_PASS_KEY` set only in cPanel
- [ ] `DATA_DIR`/`UPLOADS_DIR` are absolute and outside the checkout

## Deploy and verify

- [ ] Git checkout updated from the approved branch.
- [ ] `npm ci` completed without using a global install.
- [ ] `npm run build` completed; `client/dist/.htaccess` exists.
- [ ] Static `client/dist` contents copied to `public_html`.
- [ ] Node application restarted from cPanel.
- [ ] `/api/health` returns HTTP 200.
- [ ] Direct refresh works for `/`, `/gallery`, `/admin`, and nested admin
      pages.
- [ ] Login/logout, role permissions, CRUD, exports, and pass-key protection
      tested.
- [ ] Upload, image display, private work-image authorization, and persistence
      tested across restart.
- [ ] CORS has no wildcard in production and cookies are Secure.
- [ ] Logs contain no secrets or localhost production URLs.
- [ ] Database row counts and audit history match the pre-cutover snapshot.

## Current status

Local preparation is complete, but deployment is **blocked and unverified**
until Webname resolves the Node.js account error. No claim of hosting-side
startup, database connectivity, authentication, or upload testing is made.
