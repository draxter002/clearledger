# Database

The relational model is documented in [ERD.md](./ERD.md), with the Prisma schema in
[`schema.prisma`](./schema.prisma) and SQL migrations in `migrations/`.

## Migrate and seed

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
initial version of the risk rules. The seed includes deliberately suspicious synthetic profiles
and multi-layer ownership examples.

The recursive ownership query is kept in `queries/ownership_tree.sql` and exercised by the API
integration tests. Those tests, as well as the audit immutability tests, require a migrated and
seeded database.
