# Webspace production environment template

This is a documentation template only. Do not commit a populated `.env` file.
Set these values in Arsenal's Node.js application environment editor.

```dotenv
NODE_ENV=production
PORT=<hosting-provided-port>

# Webspace PostgreSQL value; never use example credentials.
DATABASE_URL=<postgresql-connection-string>
DATABASE_SSL=<true-or-false-after-provider-verification>

# Generate unique values outside Git.
JWT_SECRET=<random-secret-at-least-16-characters>
DEBT_DELETE_PASS_KEY=<random-secret>
SETUP_SECRET=<random-secret>

CLIENT_ORIGIN=https://javohirautoservis.uz
FRONTEND_URL=https://javohirautoservis.uz
API_BASE_URL=https://api.javohirautoservis.uz
TRUST_PROXY=true
LOG_LEVEL=info

DB_POOL_MAX=5
DB_IDLE_TIMEOUT_MS=30000
DB_CONNECT_TIMEOUT_MS=10000
DB_STARTUP_RETRY_MS=500
DB_STARTUP_RETRY_MAX_MS=10000
DB_TRACE_QUERIES=false

# Persistent paths outside the Git checkout.
DATA_DIR=/home/javohira/domains/javohirautoservis.uz/avtoservis-data
UPLOADS_DIR=/home/javohira/domains/javohirautoservis.uz/avtoservis-uploads

# Optional shared rate-limit store. Leave unset if Redis is not provisioned.
# REDIS_URL=redis://<host>:<port>

# Optional R2/S3 storage. Leave all unset for persistent local storage.
# R2_ACCOUNT_ID=
# R2_ACCESS_KEY_ID=
# R2_SECRET_ACCESS_KEY=
# R2_BUCKET=
# R2_PUBLIC_BASE_URL=
# R2_PRIVATE_BUCKET=
```

`VITE_API_BASE` is a frontend build-time variable, not a secret. For the
recommended API subdomain, create `client/.env.production` containing:

```dotenv
VITE_API_BASE=https://api.javohirautoservis.uz
```

For a confirmed same-origin Apache proxy, use an empty value:

```dotenv
VITE_API_BASE=
```

Never put `DATABASE_URL`, JWT secrets, R2 keys, Redis credentials, or private
keys in a `VITE_*` variable.
