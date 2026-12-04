# Deployment

ClearLedger is a synthetic-data portfolio prototype, not a production compliance product. Deploy it
only with synthetic data and a managed PostgreSQL database. The steps below describe one supported
layout: a Node API on Render, a static React app on Vercel, and a same-origin rewrite from the web
host to the API. No provider account or live service is created by this repository.

## Database

Create a managed PostgreSQL database and keep its connection URL private. Configure the API's
`DATABASE_URL` with the provider's recommended connection string. Use the private/internal URL when
the API and database share a provider network.

Apply migrations as a release/deploy command:

```sh
npm run db:migrate
```

Seed synthetic demo data only when the deployment should include the demo accounts and sample
businesses:

```sh
npm run db:seed
```

The seed creates admin, analyst, and auditor accounts that share `DEMO_USER_PASSWORD`. Treat that
value as a secret, use a unique strong value (maximum 72 UTF-8 bytes), and do not publish it as a
demo credential. Seeding does not belong in every application startup.

## API on Render

Create a Node web service from the repository root, not a service rooted at `apps/api`; the project
uses npm workspaces. Select Node.js 22 and configure:

- **Build command:**

  ```sh
  npm ci --include=dev && npm run build --workspace=@clearledger/shared && npm run db:generate && npm run build --workspace=@clearledger/api
  ```

- **Start command:**

  ```sh
  npm run start --workspace=@clearledger/api
  ```

- **Release command:** `npm run db:migrate`

Include development dependencies during installation because the Prisma CLI used by the release
migration command is a root development dependency.

Configure these environment variables in the service:

| Variable                                    | Requirement                                                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                              | Managed PostgreSQL connection URL                                                                            |
| `JWT_SECRET`                                | Unique random secret of at least 32 bytes                                                                    |
| `DEMO_USER_PASSWORD`                        | Required only when seeding demo users; max 72 UTF-8 bytes                                                    |
| `NODE_ENV`                                  | `production`                                                                                                 |
| `WEB_APP_URL`                               | Public HTTPS origin of the frontend                                                                          |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional; omit to disable Google sign-in                                                                     |
| `GOOGLE_REDIRECT_URI`                       | Required for Google sign-in; use the frontend origin plus `/auth/google/callback` with the proxy setup below |

The service listens on the platform-provided `PORT`. Configure its health check to `GET /health`.
Keep one API instance while the in-process nightly monitoring scheduler is enabled; multiple API
instances can each run the same scheduled job.

## Frontend on Vercel

Create a Vercel project for the repository with the repository root as its project root. Use:

- **Build command:** `npm run build --workspace=@clearledger/shared && npm run build --workspace=@clearledger/web`
- **Output directory:** `apps/web/dist`

Configure rewrites so `/api/*` reaches the API without the `/api` prefix and `/auth/*` reaches the
API with that prefix preserved. For example, after replacing `YOUR_API_HOST` with the API's public
hostname, a `vercel.json` at the repository root can contain:

```json
{
  "rewrites": [
    {
      "source": "/api/:path*",
      "destination": "https://YOUR_API_HOST/:path*"
    },
    {
      "source": "/auth/:path*",
      "destination": "https://YOUR_API_HOST/auth/:path*"
    },
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```

Keep the API rewrites before the SPA fallback. The same-origin proxy is important: the frontend
expects `/api` and `/auth` on its own origin, and the session is an `httpOnly`, secure cookie. Direct
cross-origin API requests are not configured with CORS. For Google sign-in, register the frontend
origin's `/auth/google/callback` URL with Google and set it as `GOOGLE_REDIRECT_URI`; this keeps the
OAuth transaction cookie on the browser origin while the proxy forwards the callback to the API.
Set `WEB_APP_URL` to the frontend's HTTPS origin.

The API accepts RFI uploads up to 5 MB. Confirm that the frontend host's proxy allows request bodies
slightly larger than that limit before enabling RFI uploads through it.

## Smoke checks

After deployment:

1. Confirm the API responds to `/health`.
2. Sign in with an intentionally configured demo account, if demo data was seeded.
3. Onboard and screen a synthetic business, resolve its case, and inspect its audit trail.
4. Verify the app works at mobile and desktop widths.
5. Confirm scheduled monitoring, database backups, and RFI upload size limits with the chosen
   hosting provider.

Do not run the Playwright flow against a production database; it creates persistent synthetic
records. The automated test flow and CI setup are documented in the root [README](../README.md).
