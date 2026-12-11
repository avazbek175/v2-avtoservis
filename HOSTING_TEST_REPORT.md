# Webspace deployment test report

Date of local verification: 2026-12-11.

## Executed successfully

| Check | Result |
|---|---|
| `npm ci --ignore-scripts` | Passed |
| `npm run build` | Passed; Vite generated `client/dist` |
| `npm run typecheck` | Passed for server and client |
| `npm run build:server` | Passed; backend type check completed |
| `npm test` | Passed: 5 suites, 26 tests |
| `node --check app.js` | Passed |
| `git diff --check` | Passed |
| Migration test database | Passed; migrations 001–012 applied to embedded PostgreSQL |
| Authentication/authorization tests | Passed |
| Debt/expense ledger tests | Passed |
| Inventory/worklog transaction tests | Passed |
| Frontend `.htaccess` copied to `client/dist` | Confirmed |

The test suite covered login/setup/session invalidation, role permissions,
inventory movement integrity, worklog material transactions, debt payments and
currency checks, expense voiding, exports and audit behavior.

## Not executed

These require Webspace credentials or the hosting provider:

- Node.js Application Manager startup on Webspace
- Webspace-assigned `PORT` behavior
- Real PostgreSQL connection and SSL mode
- `https://api.javohirautoservis.uz/api/health`
- Apache-to-Node reverse proxy behavior
- DNS/HTTPS certificate behavior
- Production authentication against the real database
- Upload persistence on the real hosting filesystem
- Browser testing of the deployed domain

The earlier provider error was:

```text
No such user: javohira
```

Therefore deployment is not represented as successful. Local tests use an
embedded PostgreSQL instance and do not validate Webspace credentials or
production records.

## Required post-enable smoke test

After Webspace enables Node.js and PostgreSQL:

```bash
cd /home/javohira/domains/javohirautoservis.uz/v2-avtoservis
npm ci
npm run build
curl -f https://api.javohirautoservis.uz/api/health
```

Then verify frontend direct refresh, login/logout, admin permissions, CRUD,
Excel export, public/private image access, upload persistence after restart,
and database row-count/audit preservation against the migration backup.
