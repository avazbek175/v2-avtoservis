# GitHub and cPanel deployment

These steps assume Webname has fixed Setup Node.js App and supplied Node.js
20+ for the account.

## 1. Git checkout

1. Push this repository to a private GitHub repository (HTTPS deploy token or
   an SSH deploy key; never commit a password or private key).
2. In **cPanel → Git Version Control → Create**, enter the repository URL,
   select the deploy branch, and choose a checkout path outside `public_html`,
   for example `/home/CPANEL_USER/avtoservis`.
3. Use **Update from Remote** after each approved deployment. Git cloning does
   not install packages, build files, or start Node.

## 2. Install and build

In SSH Terminal, from the checkout:

```bash
cd /home/CPANEL_USER/avtoservis
npm ci
cp .env.example .env
# edit .env in cPanel or with an editor; never commit it
npm run build
```

Set the frontend build variable before `npm run build` as described in
`FRONTEND_DEPLOYMENT.md`. Copy `client/dist/*` (including `.htaccess`) to the
Apache document root. If Git deploy hooks are unavailable, do this with File
Manager/rsync after each build.

## 3. Create the Node.js application

In **cPanel → Setup Node.js App → Create Application**, use:

| Field | Value |
|---|---|
| Node.js version | 20.x or newer |
| Application mode | Production |
| Application root | `/home/CPANEL_USER/avtoservis` |
| Application URL | `https://api.example.com` (recommended) |
| Startup file | `app.js` |
| Application entry point | `app.js` |

If the UI provides an application startup command instead, use `node app.js`.
Do not select `server.js`; it is not the project's entry point.

After creating the app, use cPanel's **Run NPM Install** if available, or
`npm ci` in SSH. Do not use a system-wide install.

## 4. Production environment

Create the values in the Node app's environment-variable editor. Required
values are `NODE_ENV=production`, the assigned `PORT` (normally injected by
cPanel; do not replace it with a public port), `DATABASE_URL`, `JWT_SECRET`,
`DEBT_DELETE_PASS_KEY`, `FRONTEND_URL`, `CLIENT_ORIGIN`, `API_BASE_URL`,
`DATA_DIR`, and `UPLOADS_DIR`. Use absolute paths such as
`/home/CPANEL_USER/avtoservis-data` and
`/home/CPANEL_USER/avtoservis-uploads`.

Recommended additional values: `DATABASE_SSL=true` (if required by Webname),
`TRUST_PROXY=true` behind Apache, `DB_POOL_MAX=5` or the provider's limit, and
`LOG_LEVEL=info`. Generate secrets locally with `openssl rand -hex 32`; never
paste real secrets into Git.

## 5. Start/restart and verify

Use cPanel **Restart Application** after environment or source changes. Verify:

```bash
curl -f https://api.example.com/api/health
```

Then test the frontend, login, admin permissions, CRUD, uploads, and direct
refresh of `/admin` and another nested route. Review cPanel application logs
for startup/database errors. Do not expose `server/data`, uploads, `.env`, or
the Git checkout as Apache document-root content.
