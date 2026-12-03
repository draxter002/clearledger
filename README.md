# ClearLedger

ClearLedger is a synthetic-data compliance workbench prototype. It is not a real compliance product.

## Local development

Requirements: Docker Compose and Node.js 22 with npm.

```powershell
Copy-Item .env.example .env
docker compose up --build -d
```

Open the frontend at `http://localhost:5173`. Its health indicator calls `GET /health` through the Vite proxy. The API is also available at `http://localhost:3001/health`.

### Database setup (Phase 1)

The Docker Compose stack starts PostgreSQL. Apply the schema and seed synthetic data with:

```powershell
$env:DATABASE_URL = 'postgresql://clearledger:change-me-for-local-use@localhost:5432/clearledger'
npm run db:setup
```

This generates the Prisma client, applies the SQL migrations, and seeds 500 businesses, owners,
mock watchlist entries, analysts, and initial risk rules. See [`db/README.md`](./db/README.md)
and [`db/ERD.md`](./db/ERD.md) for the model and database commands.

If your terminal cannot connect to the published Postgres port, run the same setup from the API
container, which uses the Compose-internal database URL:

```powershell
npm run db:setup:docker
```

### Checks

After database setup, run the checks locally:

```powershell
npm ci
npm run lint
npm run format:check
npm run type-check
npm test
npm run build
```

For iterative development without containers, start PostgreSQL with `docker compose up db`, then run `npm run dev:api` and `npm run dev:web` in separate terminals.

## Workspace layout

- `apps/web`: React, Vite, and CSS Modules frontend.
- `apps/api`: Express health-check API.
- `packages/shared`: shared TypeScript contracts.
- `db`: Prisma schema, SQL migrations, seed data, ERD, and the recursive ownership query.
