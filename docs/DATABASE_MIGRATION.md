# PostgreSQL backup, migration, and restoration

## Compatibility result

Production already uses PostgreSQL through `pg`; no SQLite-to-PostgreSQL
conversion is needed and no automatic database switch is safe. The hosting's
PostgreSQL Management is the correct target. MongoDB and Redis are optional
services only; Redis improves distributed rate-limit storage but is not
required for correctness.

The current migration chain is `server/migrations/001_init.sql` through `012`.
It preserves users/password hashes, sessions, settings, services, media
references, work logs/images, debts/payments/audits, expenses/payments/audits,
inventory/ledger/audits, foreign keys, checks, and indexes. `schema_migrations`
records applied files. Startup uses an advisory lock to prevent concurrent
migration runs.

## Pre-cutover backup (never overwrite an existing backup)

Obtain the cPanel PostgreSQL host, port, database, user, and password. From a
trusted machine with PostgreSQL client tools:

```bash
mkdir -p backups
pg_dump --format=custom --no-owner --no-acl \
  --file="backups/avtoservis-$(date +%Y%m%d-%H%M%S).dump" \
  "$DATABASE_URL"
```

Also copy the complete existing `UPLOADS_DIR`, preserving filenames and
permissions. Record the dump checksum and keep at least two independent,
read-only copies. A backup is valid only after a test restore to a separate
database:

```bash
createdb avtoservis_restore_test
pg_restore --clean --if-exists --no-owner --no-acl \
  --dbname=avtoservis_restore_test backups/FILE.dump
```

`--clean` is permitted only on the disposable restore-test database, never on
the production database.

## Reversible cutover

1. Put the current application in maintenance/read-only mode if the provider
   supports it, or schedule a short write freeze.
2. Take a final `pg_dump` and uploads snapshot with a new timestamp.
3. Create an empty cPanel PostgreSQL database and user, or use the existing
   verified production database. Never drop/truncate the source database.
4. Restore the dump into the target with `pg_restore --no-owner --no-acl`.
5. Set `DATABASE_URL` and absolute persistent storage paths in the Node app.
6. Start the app. Its migrations only add/apply missing tracked schema files;
   inspect logs before enabling traffic.
7. Compare row counts, users, audit rows, media references, and sample admin
   login. Keep the old database and uploads untouched until acceptance.
8. Roll back by stopping the new app and restoring the previous environment
   values; do not run destructive “rollback SQL”.

For a new empty database, `npm run db:migrate` (or the startup readiness gate)
applies migrations. Run `npm run setup` only when intentionally creating the
first administrator with `SETUP_SECRET`; do not run seed/setup against a
populated production database without reviewing its behavior.

## Data safety rules

Do not run `DROP`, `TRUNCATE`, or bulk `DELETE` during deployment. Existing
tracked migrations contain historical constraint changes; review and test them
against a backup before applying to any existing database. Keep database and
uploads outside the release checkout so Git updates cannot remove them.
