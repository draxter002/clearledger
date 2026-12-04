# ClearLedger: Interview Guide

This guide is a project walkthrough and speaking aid. It describes the current implementation, not
a production compliance system. All records and watchlist entries are synthetic.

## 1. The project in one sentence

**ClearLedger is a compliance operations workbench prototype where analysts onboard businesses,
screen them with an explainable risk engine, manage resulting cases, and review an append-only audit
trail.**

Its intended users are:

- **Admins**, who manage scoring rules and thresholds and can work cases.
- **Analysts**, who onboard businesses, initiate screening, and investigate cases.
- **Auditors**, who have read-only access to operational records and audit history.

### A short opening pitch

> I built ClearLedger as a full-stack KYB-style compliance workbench using React and TypeScript,
> Express, PostgreSQL, and Prisma. An analyst can create a business profile, screen the business
> and its owners against a synthetic watchlist, and review an explainable, versioned risk score.
> A review or escalation can create a case, which analysts manage with notes and status changes.
> Those changes are recorded in an append-only audit trail. The project also includes admin rule
> configuration, an ownership graph, nightly monitoring, CSV export, and a tokenized document
> request flow.

## 2. Product boundaries

ClearLedger is an independent learning and portfolio prototype. It is not affiliated with any
compliance vendor and does not make real-world compliance determinations.

Implemented data is synthetic. Screening uses a seeded mock watchlist; risk tiers and thresholds
are prototype policy. The project does not connect to real registries, sanctions vendors, payment
systems, identity providers for document checks, or an LLM. A Google OpenID Connect sign-in option
exists, but it is optional and requires the operator's own OAuth credentials.

## 3. Technology stack

| Area             | Technology                                           | How it is used                                                          |
| ---------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| Frontend         | React 18, strict TypeScript, Vite                    | Single-page workspace and local development/build tooling               |
| UI styling       | CSS Modules and CSS custom properties                | Component-scoped styles, shared design tokens, responsive layouts       |
| Server state     | TanStack Query                                       | Fetching, caching, loading/error states, and mutation invalidation      |
| Wizard state     | React `useReducer`                                   | Business onboarding steps and validation state                          |
| Client routing   | Small History API router                             | Maps the current pathname to a lazily loaded page                       |
| Charts and graph | Recharts and React Flow                              | Dashboard charts and the interactive ownership graph                    |
| API              | Node.js 22, Express, TypeScript                      | REST endpoints, middleware, services, and scheduled job startup         |
| Contracts        | Zod in `packages/shared`                             | Shared request/response validation and TypeScript contracts             |
| Database         | PostgreSQL                                           | Relational records, JSONB evidence/breakdowns, constraints, and indexes |
| Data access      | Prisma plus parameterized SQL                        | Typed CRUD and the recursive ownership-tree query                       |
| Authentication   | bcryptjs, JWT (`jose`), httpOnly cookies             | Password verification, signed sessions, and optional Google OIDC        |
| Background work  | node-cron                                            | Nightly monitoring schedule                                             |
| Tests            | Vitest, React Testing Library, Supertest, Playwright | Unit, component, API/integration, and browser-level acceptance tests    |
| Local/CI         | Docker Compose, GitHub Actions                       | Local PostgreSQL/app services and automated checks                      |

Two brief-listed tools are not currently active in the UI: **Zustand** is a dependency but there is
no Zustand store; UI state currently uses component state and `useReducer`. **TanStack Virtual** is
not used because the main lists are server-paginated rather than unbounded client-side collections.
The list pages currently request bounded pages.

## 4. Architecture

```text
React SPA
  ├─ page/components
  ├─ TanStack Query hooks and API modules
  └─ /api and /auth requests
          │
          │ same-origin requests; Vite proxy locally
          ▼
Express API
  ├─ routes: parse/validate inputs, enforce authentication/roles, shape responses
  ├─ services: business workflows and transactions
  ├─ repositories: Prisma database access
  ├─ scoring: deterministic pure functions
  └─ jobs: nightly monitoring
          │
          ▼
PostgreSQL
  ├─ migrations and relational constraints
  ├─ JSONB assessment breakdowns and audit before/after values
  └─ pg_trgm indexes and recursive ownership query
```

### Backend request path

1. A route receives the HTTP request.
2. Middleware validates its body, route parameters, or query using shared Zod schemas.
3. Authentication middleware reads the session cookie, verifies the JWT, then reloads the user and
   role from the database.
4. Role middleware rejects operations the user cannot perform.
5. The route calls a service. In this repository, route modules also perform the controller-like
   request/response work; there is no separate `controllers/` directory.
6. Services apply business rules and call repositories. Repositories own database access.
7. A centralized error handler returns the standard shape
   `{ error: { code, message, details? } }`.

The scoring engine is intentionally separate from I/O: it accepts business, owner, screening,
rule, and threshold inputs and returns a deterministic score and explanation.

### Frontend request path

Page components use API modules for HTTP requests and TanStack Query for server state. During local
development, Vite proxies `/api` to the API (stripping the `/api` prefix) and `/auth` to the API.
For a static deployment, the hosting platform must provide equivalent same-origin rewrites. This
keeps the httpOnly cookie on the frontend's origin; the application is not configured for direct
cross-origin API requests.

Routes are handled by a small History API router rather than a full routing library. Larger pages,
charts, and the ownership graph are loaded on demand.

## 5. Repository map

```text
apps/
  web/                 React UI, API client modules, CSS Modules, pages, component tests
  api/                 Express routes, middleware, services, repositories, jobs, API tests
packages/
  shared/              Zod schemas and shared contracts
db/
  schema.prisma        Prisma data model
  migrations/          Versioned PostgreSQL migrations
  seed.ts              Synthetic users, businesses, watchlist, rules, and sample case
  queries/             Raw SQL, including the recursive ownership query
docs/
  DEPLOYMENT.md        Managed-host deployment procedure
  INTERVIEW_GUIDE.md   This project walkthrough
```

## 6. Data model and integrity

The main entities are:

- `users`: email, password hash (nullable for some OIDC-created accounts), and role.
- `businesses`: legal name, country, tax ID/type, industry, website, incorporation date, status,
  and claimed USD revenue.
- `owners`: business relationship, optional parent owner, ownership percentage, and optional
  identity details.
- `watchlist_entries`, `screening_runs`, and `screening_hits`: mock screening source and results.
- `rules` and risk thresholds: versioned configuration.
- `risk_assessments`: total decision plus a JSONB rule-by-rule breakdown.
- `cases` and `case_comments`: analyst workflow and collaboration.
- `audit_events`: actor, entity, action, before/after JSONB, and timestamp.
- `monitoring_runs`, `rfi_requests`, and `rfi_documents`: Phase 7 background monitoring and
  document-request records.

PostgreSQL enforces foreign keys and business constraints, including unique `(country, tax_id)`.
The schema includes indexes for case queues and trigram-based name search. JSONB is used where a
versioned assessment explanation or before/after snapshot is more useful than many fixed columns.
The ownership graph uses a recursive CTE to traverse parent-child ownership records and calculate
effective percentages.

Audit events are append-only: database-level protections reject update/delete/truncate attempts.
Operations that change a case or business state and write the corresponding audit event use a
transaction so the state change and its audit record succeed or fail together.

## 7. User journey, starting at sign-in

### Step 1: Sign in

The login page checks whether optional Google sign-in is configured, then accepts an email and
password. `POST /auth/login` validates the request, compares the password with its bcrypt hash,
creates an eight-hour signed JWT, and sets it in an httpOnly, SameSite=Lax cookie. The cookie is
marked Secure in production. Protected pages call `GET /auth/me`; the API reloads the user's role
from the database rather than trusting role data from the browser.

Google sign-in uses OpenID Connect with the `openid` and `email` scopes, state/nonce validation, and
PKCE. Existing Google-verified emails retain their database role. New Google users complete a
profile form and receive the analyst role.

Seeded demo identities include `admin@clearledger.test`, `analyst1@clearledger.test`, and
`auditor@clearledger.test`. They share the configured `DEMO_USER_PASSWORD`; the actual password is
an environment value and should not be committed or published.

### Step 2: Overview dashboard

After authentication, the Overview page requests dashboard statistics. It presents queue depth,
case status counts, review-time information, risk distribution/latest decisions, and other
operational summaries. All three roles can view dashboard statistics.

### Step 3: Onboard a business

An admin or analyst opens **Businesses → Start onboarding**. The wizard has three steps:

1. **Business details:** legal name, country, tax identifier, industry, and optional website,
   incorporation date, and claimed revenue.
2. **Owners:** one or more beneficial owners with ownership percentages.
3. **Review:** check the collected details before submission.

Tax-ID validation has country-specific formats for US EIN, UK VAT, and India GSTIN; other
two-letter countries use a generic identifier. The user can save a draft and resume it later.
Submitting requires at least one valid owner and changes the business from `draft` to `pending`.

Typical API operations are `POST /businesses` for a draft, `PATCH /businesses/:businessId` for a
draft update, and `POST /businesses/:businessId/submit` for submission. Draft changes and owner
updates are transactional. Business submission writes its status-change audit event atomically.
Auditors cannot create or edit business profiles.

### Step 4: Screen and score

**Important current behavior:** submission does not itself run screening. An admin or analyst
initiates screening with `POST /businesses/:businessId/screen`. Nightly monitoring also screens
eligible businesses. This distinction is useful to call out in a demo: onboarding and screening are
separate operations in the current implementation.

The screening service compares the business and owner names against the seeded mock watchlist.
Names are normalized for accents, punctuation, and token order; edit-distance similarity is used,
and matches at or above 82% are stored. Country-qualified watchlist records are compared only with
subjects in that country. The run, hits, and risk assessment are persisted transactionally.

The deterministic scoring engine evaluates six explainable rules:

1. Country risk tier.
2. Business age and claimed revenue.
3. Industry risk.
4. Screening hits and category.
5. Ownership opacity and structure depth.
6. Website signals.

Each rule returns a score and human-readable reason. A weighted sum is rounded to an integer and
classified using versioned thresholds: below 30 is auto-approve, 30–69 is review, and 70 or higher
is escalate. Each saved assessment includes its rule contributions, reasons, rule versions, and
threshold version. A screen that needs review or escalation can open a case; an auto-approved
result does not need a manual-review case.

**Example:** the E2E flow creates a synthetic KP business in a high-risk industry, with recent
revenue and no website. Its stored breakdown totals 47: the country contributes 18 points, business
age 8.25, industry 13.5, ownership 0.75, website 6.5, and screening 0. The UI can show both the
overall decision and each explanation. This is a demo of traceability, not a recommended real
policy.

### Step 5: Work a case

The **Cases** queue is paginated and can be filtered by status, priority, assignee, and business
name. An analyst can open a case, review the business and owners, inspect screening matches and
rule explanations, assign a reviewer, set an SLA due date and priority, add notes, and move the case
through its workflow.

Case statuses are `open`, `in_review`, `awaiting_information`, `escalated`, `resolved`, and
`closed`. Closing is terminal. A business does not get duplicate active cases on every rescreen;
monitoring can reopen a resolved case when risk rises.

Case updates and comments are written together with their audit entries. The API returns
role-specific access errors for unauthorized writes; the auditor interface is read-only.

### Step 6: Request more information (optional)

An admin or analyst can create an RFI request from a case. The API returns a high-entropy, one-time
tokenized upload URL that expires after seven days; the reviewer shares that link manually. The
public upload page accepts one PDF, JPEG, or PNG up to 5 MB. Only the token hash is stored, and the
document bytes are stored in PostgreSQL. Completing an upload and writing its audit record are
atomic. A case becomes **Awaiting information** while eligible requests remain outstanding and
returns to **Open** after they are fulfilled.

### Step 7: Audit, export, and oversight

The case detail page shows its audit history. Admins and auditors can also search the global audit
log and export filtered events to CSV. CSV output neutralizes spreadsheet-formula values. Auditors
can inspect operational evidence without changing cases.

An admin can view and edit rule weights and decision thresholds. Updates create new configuration
versions and audit events. The threshold simulator estimates how stored assessments would be
distributed under proposed bands; it does not overwrite previous decisions.

The ownership graph is available from a case. It displays layered ownership and calculated
effective percentages and is read-only.

### Step 8: Nightly monitoring

The API starts a UTC node-cron job at 02:00 daily. It screens pending and active businesses and
stores monitoring runs and assessments. A higher risk decision can open or reopen a case. The
current scheduler is in-process and configured to avoid overlapping runs in that process; run a
single API instance until a distributed scheduler/lock is introduced.

## 8. Role summary

| Capability                                   | Admin | Analyst | Auditor   |
| -------------------------------------------- | ----- | ------- | --------- |
| Sign in and view dashboard                   | Yes   | Yes     | Yes       |
| Create/update/submit businesses              | Yes   | Yes     | No        |
| Initiate screening                           | Yes   | Yes     | No        |
| Read and work cases                          | Yes   | Yes     | Read-only |
| Change case status, assignment, or add notes | Yes   | Yes     | No        |
| Read global audit log / download CSV         | Yes   | No      | Yes       |
| Read rules                                   | Yes   | Yes     | Yes       |
| Change rule weights and thresholds           | Yes   | No      | No        |
| Read ownership graph                         | Yes   | Yes     | Yes       |

The API enforces permissions with middleware; hiding a page or button in the frontend is not the
security boundary.

## 9. Development workflow

### Local Docker Compose workflow

Requirements are Node.js 22, npm, and Docker Compose.

```powershell
Copy-Item .env.example .env
docker compose up --build -d
$env:DATABASE_URL = 'postgresql://clearledger:change-me-for-local-use@localhost:5432/clearledger'
npm run db:setup
```

Open the frontend at `http://localhost:5173`; the API is at `http://localhost:3001`. If the host
cannot access PostgreSQL's published port, run `npm run db:setup:docker` from the repository root.
The Compose containers run the development servers; the Render deployment procedure uses a
compiled API start command instead.

### Host development workflow

After creating `.env` and starting PostgreSQL, apply migrations and seed the local database with
`npm run db:setup`. Start the API and web app in separate terminals:

```powershell
npm run dev:api
npm run dev:web
```

Use the host-reachable `DATABASE_URL` when running commands from the host; a Compose-only hostname
such as `db` is not resolvable by host-run tests.

### Quality checks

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

The API suite uses Supertest and an actual migrated/seeded PostgreSQL database for integration
cases. The web suite uses React Testing Library and jsdom. Playwright starts the API and frontend on
ports 3002 and 4173 and exercises a complete path: analyst sign-in, onboarding, screening, case
resolution, and audit verification. It writes persistent synthetic business/case/audit rows; use a
disposable or development database, never production.

At the latest local verification, the suites reported 57 API tests, 19 web tests, and one
end-to-end flow passing.

The CI workflow runs on pushes and pull requests with PostgreSQL 16 and Node.js 22. It installs
dependencies, migrates/seeds the database, runs lint/format/type checks, tests and build, installs
Chromium, and runs the browser flow.

## 10. Phased development history

The project was built one phase at a time:

| Phase | Delivery                                                                    |
| ----- | --------------------------------------------------------------------------- |
| 0     | Setup and foundations                                                       |
| 1     | PostgreSQL model, migrations, repositories, seed data                       |
| 2     | Authentication, roles, and API skeleton                                     |
| 3     | Risk scoring and watchlist screening                                        |
| 4     | Business onboarding                                                         |
| 5     | Case management and append-only audit                                       |
| 6     | Dashboard, rules/simulator, and ownership graph                             |
| 7     | Nightly monitoring, CSV export, and tokenized RFI                           |
| 8     | Performance, accessibility, and responsive polish                           |
| 9     | E2E testing, CI integration, deployment guidance, and project documentation |

## 11. Design decisions worth discussing

- **Why shared Zod schemas?** The browser and API share request/response contracts, reducing
  validation drift. The API still validates every boundary independently.
- **Why keep scoring pure?** It makes the score reproducible, unit-testable, and explainable without
  database or network dependencies.
- **Why PostgreSQL?** The domain is relational and benefits from foreign keys and transactions.
  JSONB is appropriate for rule breakdowns and audit snapshots; `pg_trgm` supports fuzzy-name
  search; a recursive CTE handles ownership depth.
- **Why an append-only audit log?** Review decisions need a tamper-resistant history. State changes
  and their audit records are committed atomically, and database triggers reject mutation of
  existing events.
- **Why server pagination instead of virtualization?** Lists are fetched in bounded pages. That
  keeps payloads bounded without adding a virtual-list dependency for the current page sizes.
- **Why same-origin API rewrites?** They preserve the cookie-based session model without adding
  permissive cross-origin credential handling.
- **How is the score explained?** The API persists the per-rule score, weight, contribution,
  reason, rule version, and threshold version with each assessment.

## 12. Honest limitations and next steps

- Screening is against a synthetic watchlist with prototype matching thresholds. There are no real
  data-provider integrations or legal/compliance guarantees.
- A submitted business must be screened separately in the current flow; onboarding does not
  automatically invoke the screening endpoint.
- The risk policy and country/industry tiers are demo rules and have no FX conversion for revenue.
- RFI links are shared manually; there is no email delivery integration.
- The nightly scheduler is process-local; multi-instance deployments need distributed job
  coordination and operational monitoring.
- Zustand is installed but not used, and lists are paginated rather than virtualized.
- A production deployment has not been created by this repository. Follow
  [`DEPLOYMENT.md`](./DEPLOYMENT.md) with provider accounts and secrets supplied by the operator.
- At the time this guide was written, the repository-wide Prettier check reports 28 pre-existing
  files as unformatted; the Phase 9 files themselves pass targeted formatting checks.

## 13. A five-minute demo order

1. Sign in as an analyst and point out that the session is a server-verified httpOnly cookie.
2. Show the Overview queue summary.
3. Create and submit a synthetic business with one owner.
4. Call the screening endpoint for that business and show the persisted decision breakdown.
5. Open its case, add a note, assign it, and resolve it.
6. Show the status and comment audit events; optionally export audit CSV.
7. Switch to an auditor account to demonstrate read-only access.
8. Finish with the Rules simulator or ownership graph, then state clearly that all data and
   heuristics are synthetic.

## 14. Likely interviewer follow-ups

**How do you make a risk result explainable?**  
The scoring engine is a pure function. It returns a score and reason per rule; the weighted
contribution, rule version, threshold version, and final decision are persisted with the assessment.

**What protects an audit record from being changed later?**  
The database rejects update, delete, and truncate operations on audit events. The service writes
the business/case mutation and its audit event in the same transaction.

**How are permissions enforced?**  
The API verifies the session cookie, reloads the user and role from PostgreSQL, then applies
role-check middleware at the route. Frontend page hiding is only a usability layer.

**Why are the browser and API validation schemas shared?**  
Shared Zod contracts reduce client/server drift, while the API still validates every request
independently at its trust boundary.

**What is the current limitation in the onboarding-to-review path?**  
Submitting moves a valid business to pending; an analyst/admin then invokes screening separately.
Nightly monitoring screens eligible pending/active businesses. Exposing a first-screen action in
the product UI would make that workflow more discoverable.

**What would need to change before running multiple API instances?**  
The cron job is process-local, so each instance could run the nightly cycle. I would move scheduling
to a single worker or add distributed coordination before horizontal API scaling.

**Is this ready to make actual compliance decisions?**  
No. The watchlist and risk policy are synthetic heuristics for demonstrating architecture and
workflow. Real deployment would require vetted data providers, policy/legal review, operational
controls, monitoring, and security/privacy assessment.

**Was the project deployed live?**  
No live provider deployment is included. The repository has an operator-run Render/Vercel guide;
the operator must supply provider accounts, domains, database, OAuth settings, and secrets.
