# ClearLedger: Project Brief for the AI Agent

> Read this file fully before writing any code. It is the source of truth for what we are building, the tech stack, the conventions, and the rules you must follow. We build **one phase at a time**; I will give you a prompt for each phase. Do not build ahead of the current phase.

---

## 1. What we are building

**App name:** ClearLedger

**One-line pitch:** A compliance workbench for small fintechs where analysts onboard businesses, score their risk with an explainable engine, review flagged cases, and keep a tamper-evident audit trail.

**Inspiration:** The product category of AiPrise (KYB/KYC compliance platform). ClearLedger is an independent prototype. It must **not** copy AiPrise's branding, copy text, layout, or visual style. All data is **synthetic**. It is a learning/portfolio project, not a real compliance product.

**Primary users**
- **Admin:** manages rules, thresholds and users.
- **Analyst:** works the case queue, reviews businesses, makes decisions.
- **Auditor:** read-only access to cases, audit trail and exports.

---

## 2. Tech stack (mandatory)

| Layer | Technology |
|---|---|
| Frontend | React 18 + **TypeScript (strict)**, built with Vite |
| Server state | TanStack Query |
| Client state | Zustand (UI state only); `useReducer` for the onboarding wizard |
| Styling | Hand-written **CSS Modules** + CSS custom properties (design tokens). **Mobile-first**, semantic HTML. No UI kit, no Tailwind. |
| Charts / graph | Recharts; React Flow for the ownership graph |
| Large lists | TanStack Virtual |
| Backend | **Node.js + Express + TypeScript** (REST API) |
| Validation | **Zod** schemas in a shared package, used by both frontend and backend |
| Database | **PostgreSQL** (relational design, JSONB for evidence/breakdowns, `pg_trgm` for fuzzy search) |
| DB access | Prisma (or Drizzle) for typed CRUD; **raw SQL** for the heavy reports and the recursive ownership query |
| Auth | JWT in httpOnly cookies, bcrypt, role-based access control |
| Jobs | node-cron (monitoring runs) |
| Testing | Vitest, React Testing Library, Supertest; Playwright for one end-to-end flow |
| DevOps | Docker Compose, GitHub Actions CI |
| Deploy | Frontend on Vercel/Netlify; API and Postgres on Render/Railway |

Do not introduce other major dependencies without asking me first.

---

## 3. Features

### MVP
1. **Auth and roles** (admin, analyst, auditor) with protected routes and server-side permission checks.
2. **Business onboarding wizard:** multi-step (business details, owners, review), inline validation, draft saving, and a country-specific tax ID field (EIN for US, VAT for UK, GSTIN for India).
3. **Risk scoring engine:** rule-based, deterministic, versioned, and **explainable**. Every score stores a per-rule breakdown with reasons.
4. **Watchlist screening** against a seeded mock dataset (sanctions, PEP, adverse media) using fuzzy name matching.
5. **Case management:** filterable and sortable queue, assignment, status transitions, comments, SLA due dates.
6. **Audit trail:** append-only record of every state change, written in the same transaction as the change.
7. **Dashboard:** queue depth, average review time, risk distribution.

### Differentiators
- **"Why this score" panel** showing each rule's contribution.
- **Threshold simulator:** change thresholds and see projected counts of auto-approved, review and escalated cases.
- **UBO ownership graph:** interactive, layered ownership with effective ownership percentages.
- **Case summary generator:** templated summary from the evidence (an LLM version is optional later).
- **Audit export** to CSV (PDF optional).

### Stretch (only if time remains)
- Nightly **monitoring job** that re-screens and re-scores businesses and opens cases when a threshold is crossed.
- **RFI flow:** request a document through a tokenized link and move the case back to the queue when it is uploaded.
- Dark and light themes.

### Explicit non-goals
Real registry or data-vendor integrations, biometrics and liveness, KYC document OCR, payments, and any marketing or partner pages.

---

## 4. Architecture

```
React SPA  --REST/JSON-->  Express API  -->  PostgreSQL
(TanStack Query + Zustand)   routes -> controllers -> services -> repositories
                             |- scoring engine (pure functions)
                             |- screening service (fuzzy matching)
                             '- cron jobs (monitoring)
```

**Backend layering rules**
- Controllers: parse and validate input, call a service, shape the response. No business logic.
- Services: business logic and transactions.
- Repositories: all database access. No SQL outside this layer.
- Scoring engine: **pure functions**, no I/O, fully unit tested.

---

## 5. Data model (core tables)

- `users` (id, email, password_hash, role, created_at)
- `businesses` (id, legal_name, country, tax_id, tax_id_type, industry, website, incorporated_on, status, created_at)
- `owners` (id, business_id, name, dob, nationality, ownership_pct, parent_owner_id)
- `screening_runs` (id, business_id, type, ran_at)
- `screening_hits` (id, run_id, list_name, matched_name, match_score, category, resolved)
- `rules` (id, name, weight, config JSONB, active, version)
- `risk_assessments` (id, business_id, total_score, decision, breakdown JSONB, rule_version, created_at)
- `cases` (id, business_id, status, priority, assignee_id, sla_due_at, opened_at, closed_at)
- `case_comments` (id, case_id, author_id, body, created_at)
- `audit_events` (id, entity_type, entity_id, actor_id, action, before JSONB, after JSONB, at). **Append-only.**
- `monitoring_runs`, `rfi_requests` (stretch)

**Database requirements:** foreign keys everywhere, unique constraint on (country, tax_id), indexes on `cases(status, assignee_id)` and `screening_hits(run_id)`, a trigram index for name matching, a recursive CTE for ownership trees, transactions for any "change + audit event" operation, and migrations kept in `db/migrations`.

---

## 6. Risk scoring design

Each rule is a pure function returning `{ score: 0-100, reason: string }`. The total is a weighted sum. Rules:

- Country risk tier
- Business age (very new company with high claimed revenue is a flag)
- Industry risk (for example crypto or gambling)
- Screening hits, weighted by match score and category
- Ownership opacity (many layers or unnamed owners)
- Website signals (missing site or name mismatch)

**Decision bands:** below the low threshold means auto-approve; between thresholds means manual review; above the high threshold means escalate. Thresholds are editable by admins, versioned, and every assessment records the rule version used.

---

## 7. API surface

```
POST   /auth/login | /auth/logout        GET /auth/me
GET    /businesses                       POST /businesses
GET    /businesses/:id                   GET /businesses/:id/ownership-graph
POST   /businesses/:id/screen
GET    /cases?status=&assignee=&page=&sort=
GET    /cases/:id                        PATCH /cases/:id
POST   /cases/:id/comments               GET /cases/:id/audit
GET    /rules                            PUT /rules/:id          (admin)
POST   /simulate
GET    /dashboard/stats
GET    /export/audit.csv
```

Conventions: Zod validation on every input, one consistent error shape (`{ error: { code, message, details? } }`), paginated list endpoints, role checks as middleware.

---

## 8. Frontend guidelines

**Routes:** Login, Dashboard, Cases (list, detail), Businesses (list, detail, onboarding wizard), Rules and Simulator, Audit log.

**State**
- All server data goes through TanStack Query (caching, background refetch, optimistic updates with rollback on assign and status changes).
- Zustand holds only UI state: filters, selection, theme, current user.
- Do not copy server data into Zustand.

**Performance**
- Route-level code splitting with `React.lazy`/`Suspense`.
- Virtualize the case table.
- Lazy-load the graph and chart libraries.
- Debounce search and simulator inputs.
- Use `memo`/`useMemo`/`useCallback` only where profiling shows a benefit, and note it in a comment.

**HTML/CSS and responsiveness**
- Mobile-first, breakpoints near 640, 1024 and 1440px.
- Semantic landmarks, labelled inputs, visible focus, keyboard-navigable tables.
- Tables become stacked cards on small screens.
- Design tokens for color, spacing, type and radius.

**Visual identity:** dark, data-dense dashboard with a left sidebar, teal and amber accents. It must look clearly different from any marketing-site style.

**UX principles:** the analyst's first screen answers "what needs me now"; the case page centers the decision (score, reasons, evidence, actions); every empty, loading and error state is designed.

---

## 9. Repository structure

```
clearledger/
  apps/
    web/            # React app: src/{components,features,hooks,store,api,styles,pages}
    api/            # Express app: src/{routes,controllers,services,repositories,scoring,jobs,middleware}
  packages/
    shared/         # Zod schemas and shared TypeScript types
  db/
    migrations/
    seed/
  docker-compose.yml
  .github/workflows/ci.yml
  PROJECT_BRIEF.md
```

---

## 10. Phases

0. Setup and foundations
1. Database and data layer
2. Auth, roles and API skeleton
3. Scoring engine and screening
4. Business onboarding
5. Case management and audit trail
6. Dashboard, simulator and ownership graph
7. Monitoring, exports and RFI (stretch)
8. Performance, accessibility and responsive polish
9. Testing, deployment and documentation

I will send one prompt per phase. Only work on the phase I give you.

---

## 11. Rules for you (the agent)

1. **Stay in scope.** Build only the current phase. If something later is needed, leave a `TODO(phase-N)` comment and tell me.
2. **TypeScript strict.** No `any` unless justified in a comment. Share types through `packages/shared`.
3. **Validate everything** at the API boundary with Zod. Never trust client input.
4. **Security basics:** hash passwords, httpOnly cookies, parameterized queries only, no secrets in the repo, enforce roles on the server.
5. **Transactions** wherever a state change and its audit event must succeed or fail together.
6. **Tests with the code.** Every phase ships with tests for its core logic. Do not mark a phase done with failing tests.
7. **Small commits** with clear messages, one logical change each. Tag the end of each phase (`phase-N-done`).
8. **Ask before big decisions:** new dependencies, schema changes to earlier phases, or deviations from this brief.
9. **Keep it runnable.** After every phase, `docker compose up` plus the documented commands must work from a clean clone.
10. **End each phase with a short report:** what was built, how to run and test it, what is left or uncertain, and any decisions you made that I should review.

---

## 12. Definition of done (whole project)

A stranger can open the live link, log in with a demo account for each role, onboard a business, watch it get scored, work the resulting case to resolution, and see every step in the audit trail, on both phone and desktop, with passing tests and a README that explains the design.
