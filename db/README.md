# Database

The relational model is documented in [ERD.md](./ERD.md), with the Prisma schema in
[`schema.prisma`](./schema.prisma) and SQL migrations in `migrations/`.

## Migrate and seed

Set `DEMO_USER_PASSWORD` in the environment (or `.env`) before seeding. It is the shared
development password for synthetic role accounts; use a different value outside local development.
The API also requires a `JWT_SECRET` of at least 32 bytes. Compose provides local-only defaults for
both settings, which must be replaced for any deployed environment.

Start PostgreSQL, then run the root setup script once:

```powershell
docker compose up -d db
$env:DATABASE_URL = 'postgresql://clearledger:change-me-for-local-use@localhost:5432/clearledger'
npm run db:setup
```

If the host terminal cannot reach the published database port, use
`npm run db:setup:docker` after starting the Compose stack; it runs the same setup from the API
container.

`db:setup` generates the Prisma client, applies all pending migrations, and idempotently seeds
500 synthetic businesses, their owners, 50 mock watchlist entries, three analyst users, and the
initial version of the risk rules and default decision thresholds (30/70). Five synthetic flagged businesses have claimed revenue above
the prototype's USD $1,000,000 high-revenue threshold. It also creates synthetic admin, analyst, and auditor accounts
using the configured `DEMO_USER_PASSWORD`. Their emails are `admin@clearledger.test`,
`analyst1@clearledger.test` (also `analyst2` and `analyst3`), and `auditor@clearledger.test`.
The seed includes deliberately suspicious synthetic profiles and multi-layer ownership examples.

Phase 7 adds `monitoring_runs`, RFI requests, and uploaded RFI documents. Only a SHA-256 token hash is
stored for each public upload link. The database constrains RFI files to PDF, JPEG, or PNG content
up to 5 MB; uploaded bytes are stored in PostgreSQL and included in database backups.

The recursive ownership query is kept in `queries/ownership_tree.sql` and exercised by the API
integration tests. Those tests, as well as the audit immutability tests, require a migrated and
seeded database.
