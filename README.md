# ClearLedger

ClearLedger is a synthetic-data compliance workbench prototype. It is not a real compliance product.

## Phase 0: local development

Requirements: Docker Compose and Node.js 22 with npm.

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Open the frontend at `http://localhost:5173`. Its health indicator calls `GET /health` through the Vite proxy. The API is also available at `http://localhost:3001/health`.

To run the checks locally:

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
- `db`: database setup; schema and migrations are planned for Phase 1.
