# PostgreSQL and uploads migration safety

## Current database

AutoServis V2 uses PostgreSQL through `pg`. The tracked migration chain is
`server/migrations/001_init.sql` through `012_services_currency.sql`.
Important data includes users and password hashes, sessions, master
applications, settings, services, media references, work logs/images/material
snapshots, debts/payments/audits, expenses/payments/audits, and inventory
ledger/audits.

MongoDB is not used. Redis is optional and is not the source of business data.

## Backup before any cutover

Use the provider's PostgreSQL host, database, user and password:

```bash
mkdir -p /home/javohira/domains/javohirautoservis.uz/backups
pg_dump --format=custom --no-owner --no-acl \
  --file=/home/javohira/domains/javohirautoservis.uz/backups/avtoservis-YYYYMMDD-HHMMSS.dump \
  "$DATABASE_URL"
```

Never overwrite an existing backup. Use a new timestamp for every dump and
retain at least two independent copies. Separately archive the complete
`UPLOADS_DIR`, preserving object keys and permissions.

Validate a dump only in a disposable database:

```bash
createdb avtoservis_restore_check
pg_restore --no-owner --no-acl \
  --dbname=avtoservis_restore_check /path/to/backup.dump
```

Do not use `--clean` against production. If used for a restore test, the target
must be disposable.

## Reversible cutover

1. Keep the current application and database running.
2. Take a final database dump and uploads snapshot.
3. Restore into a new/empty Webspace database, or verify the existing target
   database without modifying the source.
4. Compare table names, row counts, users, audit rows, media references and
   representative financial records.
5. Configure `DATABASE_URL`, `DATA_DIR` and `UPLOADS_DIR` in the Node app.
6. Run only reviewed pending migrations on the target.
7. Start the new app and test it before DNS/proxy cutover.
8. Roll back by restoring the previous environment and routing values. Keep
   the source database and uploads untouched until acceptance.

## Destructive-operation prohibition

Do not run `DROP`, `TRUNCATE`, reset commands, bulk deletes, or development
seed data against production. Do not use a fresh seed to replace existing
users, debts, payments or audit records.

The application migration runner records applied files in
`schema_migrations` and uses an advisory lock. Review each pending SQL file
before applying it to an existing database. Migration completion does not
replace a backup.

## Upload migration

Copy old uploads into the exact persistent `UPLOADS_DIR` while retaining the
existing prefix/object-key layout:

```text
services/
oils/
promotions/
gallery/
work/
```

Do not place uploads in `client/dist`, `public_html`, `/tmp`, or a release
directory that Git updates can replace. The application validates MIME type and
size, generates UUID filenames, blocks private work paths from public static
access, and validates local path containment.
