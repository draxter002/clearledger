# ClearLedger

ClearLedger is a synthetic-data compliance workbench prototype. It is not a real compliance product.

## Local development

Requirements: Docker Compose and Node.js 22 with npm.

```powershell
Copy-Item .env.example .env
docker compose up --build -d
```

Open the frontend at `http://localhost:5173`. The frontend proxies API requests to the API service,
also available at `http://localhost:3001`.

### Database setup (Phase 1)

The Docker Compose stack starts PostgreSQL. Apply the schema and seed synthetic data with:

```powershell
$env:DATABASE_URL = 'postgresql://clearledger:change-me-for-local-use@localhost:5432/clearledger'
npm run db:setup
```

This generates the Prisma client, applies the SQL migrations, and seeds 500 businesses, owners,
mock watchlist entries, synthetic users for each role, and initial risk rules. See
[`db/README.md`](./db/README.md) and [`db/ERD.md`](./db/ERD.md) for the model and database commands.

If your terminal cannot connect to the published Postgres port, run the same setup from the API
container, which uses the Compose-internal database URL:

```powershell
npm run db:setup:docker
```

### Authentication (Phase 2)

Sign in at `http://localhost:5173/login` with one of the seeded admin, analyst, or auditor accounts.
Their emails are documented in [`db/README.md`](./db/README.md); the shared password is the value of
`DEMO_USER_PASSWORD`. The API signs an eight-hour JWT in an `httpOnly`, `SameSite=Lax` cookie and
provides `POST /auth/login`, `POST /auth/logout`, and `GET /auth/me`. Set a unique `JWT_SECRET` of
at least 32 bytes and a strong `DEMO_USER_PASSWORD` before using the app outside local development.

Google sign-in uses OpenID Connect and requests only the `openid` and `email` scopes. To enable it,
create a Google OAuth client for a web application and add
`http://localhost:3001/auth/google/callback` as an authorized redirect URI. Set
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`, then run `docker compose up -d`. Existing
accounts are matched by Google-verified email and keep their database role. New users complete a
profile form (first name, last name, organization, job title, and phone number) and receive the
analyst role. For deployment, configure the provider's redirect URI, `GOOGLE_REDIRECT_URI`, and
`WEB_APP_URL` with the deployed HTTPS origins.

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
