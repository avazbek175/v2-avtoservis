# Frontend deployment

## Build

From the repository root:

```bash
npm ci
# Same-domain API behind Apache:
printf 'VITE_API_BASE=\n' > client/.env.production
# Or use the separate API subdomain:
printf 'VITE_API_BASE=https://api.example.com\n' > client/.env.production
npm run build
```

`VITE_API_BASE` is the only frontend API setting. It must contain no secret.
Do not put database passwords, JWT keys, or cloud credentials in any `VITE_*`
variable. The build reads `client/.env.production`; it emits `client/dist`.

## Exact Apache directory contents

Copy the **contents** of `client/dist/` into the domain document root
(normally `public_html/`), including:

- `index.html`
- `assets/` (hashed JS/CSS chunks)
- `favicon.svg` if present
- `.htaccess` (copied from `client/public/.htaccess`)

Do not copy `client/src`, `node_modules`, `.env`, or server source to the
public document root. Keep the Git checkout and Node application outside
`public_html` when possible.

The included `.htaccess` preserves real files, routes unknown browser paths to
`index.html`, applies immutable caching to hashed assets, disables MultiViews,
enables `mod_deflate` when available, and blocks common secret/database file
extensions. HTTPS should be enforced using cPanel SSL/TLS “Force HTTPS
Redirect” (preferred); the API hostname must also have a valid certificate.

## API topology

For `VITE_API_BASE=https://api.example.com`, set backend:

```text
API_BASE_URL=https://api.example.com
FRONTEND_URL=https://www.example.com
CLIENT_ORIGIN=https://www.example.com
TRUST_PROXY=true
```

For a same-origin reverse proxy, leave `VITE_API_BASE` and `API_BASE_URL`
empty, use the website origin as `FRONTEND_URL`/`CLIENT_ORIGIN`, and ask
Webname to route `/api` and `/uploads` to the Node app. Apache static fallback
must not intercept those proxied paths.

## Cache invalidation

Vite asset names are hashed. Deploying a new `index.html` is sufficient; do not
manually cache old assets forever. If cPanel has an Apache cache plugin, purge
it after replacing `index.html`.
