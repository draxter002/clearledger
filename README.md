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

### Scoring and screening (Phase 3)

An authenticated admin or analyst can call `POST /businesses/:businessId/screen`. The API screens
the business and its owners against the synthetic watchlist, persists the run and its qualifying
hits, calculates a risk assessment, and saves both records in one database transaction. The first
run is recorded as `initial`; later requests are recorded as `manual`. Auditors cannot initiate
screening.

Name matching normalizes accents, punctuation, and token order, then uses edit-distance similarity.
Matches at or above 82% are stored. Watchlist entries with a country are compared only with business
or owner names from the same country. These are deterministic prototype heuristics over synthetic
data, not real sanctions or compliance determinations.

The scoring engine evaluates six pure, explainable rules. Current seeded weights sum to 100:

| Rule              | Version 1 behavior                                                                                                                                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Country risk tier | Prototype high-risk countries score 90, moderate countries 55, and other countries 10.                                                                                                                            |
| Business age      | Under one year scores 80, under two years 60, under five years 30, and older businesses 5; missing dates score 55. Under two years with claimed revenue of at least USD $1,000,000 scores 100 or 90 respectively. |
| Industry risk     | Crypto, gambling, casino, and money services score 90; import/export, precious metals, and arms score 50; other industries score 10.                                                                              |
| Screening hits    | The strongest hit is used: sanctions 100%, PEP 75%, and adverse media 50% of its match score.                                                                                                                     |
| Ownership opacity | Missing owners, unnamed owners, and deeper structures receive increasing scores; broken/cyclic ownership records score 100.                                                                                       |
| Website signals   | Missing/invalid websites, generic placeholders, name mismatches, and matching hostnames receive distinct scores.                                                                                                  |

The weighted total is rounded to an integer. By default, scores below 30 are auto-approved, 30–69
require review, and 70 or higher are escalated. The response includes each rule's score, weight,
contribution, reason, and rule version. It also persists the exact rule versions and threshold
version in the assessment breakdown; `ruleVersion` records the highest active rule version used.
The claimed-revenue field is optional and denominated in USD; the prototype has no FX conversion.
Thresholds and country/industry tiers are demo policy and must not be used for real-world decisions.

### Business onboarding (Phase 4)

Admins and analysts can use **Businesses** to create and resume business profiles through the
business details, owners, and review steps. The wizard validates tax identifiers for US EIN, UK VAT,
and India GSTIN formats, and accepts a generic identifier for other two-letter country codes.
Saving a draft requires valid business details; owners can be added later. Submitting requires at
least one valid owner and moves the business from `draft` to `pending`. Auditors have read-only
access and cannot create, edit, or submit onboarding records.

The authenticated API provides paginated `GET /businesses`, `POST /businesses` to save a draft,
`GET /businesses/:businessId` to resume it, `PATCH /businesses/:businessId` to update a draft, and
`POST /businesses/:businessId/submit` to submit it for review. US EINs and UK VAT numbers are stored
in canonical formats; tax-ID type is derived from the country code. Draft owner updates are applied
transactionally.

### Case management and audit trail (Phase 5)

Screening a submitted or active business that requires review opens one active case for that
business. Review cases start open at medium priority; escalated results open in the escalated status
with high or critical priority based on score. Re-screening does not create another case while one
remains active. A seeded high-risk case is available in the queue after database setup.

Admins and analysts can use **Cases** to filter and paginate the queue, review business owners,
screening matches and risk rules, assign cases, set an SLA due date, change priority, move cases
through their workflow, and add notes. Closing a case is terminal. Case updates, comments, and their
audit events are committed atomically. Auditors can read case details and case history but cannot
change cases or add notes.

The authenticated API provides `GET /cases` with status, priority, assignee, business-name, sort,
and pagination filters; `GET /cases/:caseId`; `GET /cases/assignees`; `PATCH /cases/:caseId`;
`POST /cases/:caseId/comments`; and `GET /cases/:caseId/audit`. Admins and auditors can view the
global, filterable `GET /audit` log. Audit events are append-only.

### Dashboard, simulator, and ownership graph (Phase 6)

The **Overview** dashboard shows the active case queue, average time to close, case status counts,
and the latest risk decision per business. Admins, analysts, and auditors can use
`GET /dashboard/stats`.

Admins can use **Rules** to edit the six active rule weights and decision thresholds. Changing a
weight proportionally adjusts the other active weights; each save creates new rule versions and
audit entries. Threshold updates are also versioned and audited.
`GET /rules` lists the active configuration, `PUT /rules/:ruleId` changes a rule weight, and
`PUT /rules/thresholds` creates a threshold version. Admin-only write access is enforced by the
API. The simulator accepts proposed thresholds at `POST /simulate` and projects auto-approval,
review, and escalation counts using each business's latest stored assessment without changing
saved decisions.

The ownership graph is available from a case's **View ownership graph** link. It uses the recursive
ownership query and displays each owner's direct and effective ownership percentages by layer.
Admins, analysts, and auditors can access `GET /businesses/:businessId/ownership-graph`; the graph
is interactive and read-only.

### Monitoring, exports, and RFI (Phase 7)

The API starts a `node-cron` monitoring task that screens pending and active businesses daily at
02:00 UTC. Monitoring assessments are recorded as `monitoring` screening runs. A case is opened
when a business moves to a higher risk decision band; a resolved case is reopened rather than
duplicated. `GET /monitoring/runs` provides the latest run counts, including businesses that could
not be screened.

Admins and auditors can download the filtered audit log as CSV from **Audit log** or
`GET /export/audit.csv`. The export uses the same entity and action filters as the audit view,
streams results in batches, and neutralizes spreadsheet formula values.

Admins and analysts can request documents from a case. `POST /cases/:caseId/rfi-requests` returns a
one-time upload link that expires after seven days; share it with the requester manually. The public
page accepts one PDF, JPEG, or PNG file up to 5 MB at `POST /rfi/:token/document`. Tokens are
high-entropy and stored only as hashes. Files are stored in PostgreSQL; upload completion and its
audit record are atomic. Cases move to **Awaiting information** while outstanding requests are
pending and return to **Open** after every unexpired request has been fulfilled. Case reviewers can
view request status and download received files; auditors have read-only access.

### Performance, accessibility, and responsive polish (Phase 8)

Workspace routes are split into on-demand bundles, case search is debounced, and business and case
lists adapt to smaller viewports. Keyboard users can skip to and focus the main content, reduced
motion is respected, and charts and ownership graphs have accessible text alternatives.

### Testing, deployment, and documentation (Phase 9)

The Playwright end-to-end test exercises analyst sign-in, business onboarding, screening, case
resolution, and its audit trail. Run it only against a local or disposable test database: it writes
a synthetic business, case, and audit events. See [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) for
managed-host deployment guidance, [`docs/INTERVIEW_GUIDE.md`](./docs/INTERVIEW_GUIDE.md) for an
interview-oriented walkthrough, and [`docs/PROJECT_EXPLAINED.md`](./docs/PROJECT_EXPLAINED.md) for
a code-verified explanation of the product, architecture, flows, and known gaps.

### Checks

After database setup, run the checks locally:

```powershell
npm ci
npm run lint
npm run format:check
npm run type-check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The end-to-end test starts the API and web development servers on ports 3002 and 4173. Set
`DATABASE_URL`, `JWT_SECRET`, and `DEMO_USER_PASSWORD` in `.env`; the database must already be
migrated and seeded. If `DATABASE_URL` in `.env` uses a Docker-only hostname, set
`PLAYWRIGHT_DATABASE_URL` to a host-accessible URL for the same test database.

For iterative development without containers, start PostgreSQL with `docker compose up db`, then run `npm run dev:api` and `npm run dev:web` in separate terminals.

## Workspace layout

- `apps/web`: React, Vite, and CSS Modules frontend.
- `apps/api`: Express API for authentication, onboarding, screening, cases, and audit history.
- `packages/shared`: shared TypeScript contracts.
- `db`: Prisma schema, SQL migrations, seed data, ERD, and the recursive ownership query.
- `docs`: deployment instructions, interview guide, and code-verified project explanation.
