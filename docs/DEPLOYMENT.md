# Deployment

This page describes the supported production shape, what has been verified, and how to put the site online. **Deploying needs your own hosting account**; nothing is deployed automatically.

## Recommended architecture
- **One Node.js service** (Node 20+) runs the API and serves the built web app from the same origin (`WEB_DIST_DIR`).
- **Managed PostgreSQL** (version 14 or later; tested against PostgreSQL 18 semantics via PGlite and the `pg` wire protocol) with automated backups.
- **TLS termination** at the platform or a reverse proxy. Set `TRUST_PROXY` to match what sits in front: `true` for one reverse proxy, a hop count, or `cloudflare` (Render).
- **SMTP provider** for password-reset and invitation emails.
- **Persistent storage** for receipts: a mounted volume, or implement `StorageService` for S3/GCS.
- Suitable hosts: any container platform (Fly.io, Render, Railway, Cloud Run with a volume or S3 adapter, ECS) or a single VM with Docker Compose.

Start with **one instance**. Sessions live in the database, so more instances work behind any load balancer, with two caveats. Rate limits are kept in memory per instance, so move them to a shared store such as Redis. The hourly alert sweep runs in-process, so enable it on one instance only (`ALERT_SWEEP_MINUTES=0` on the rest).

## Render (one-click, recommended)
1. Open the **Deploy to Render** button in the README, or go to Render dashboard → **New → Blueprint** and pick this repository.
2. Render reads `render.yaml` and creates:
   - **`synerpulse`**, a web service built from the `Dockerfile`, with health check `/api/health` and auto-deploy on every push to `main`;
   - **`synerpulse-db`**, a PostgreSQL database wired in through `DATABASE_URL`.
3. When the deploy finishes, the site is at `https://synerpulse-XXXX.onrender.com` (shown in the dashboard). `APP_ORIGIN` comes from Render's `RENDER_EXTERNAL_URL` automatically.

Preconfigured settings:
- `DEMO_MODE=true`: on first start the API loads the fictional sample household and offers "Explore the demo household" on the sign-in page, with one button per role (Owner, Admin, Contributor, Viewer). Demo accounts (`*@sample.synerpulse.test`) are locked against password, profile, session, account, household, membership and invitation changes. The demo is reset whenever it is older than `DEMO_RESET_HOURS` (24), checked at startup and hourly, so it stays correct even when the service sleeps.
- `DEMO_TIMEZONE=America/Los_Angeles`: the zone of the demo household. The container runs in UTC, and without this the demo's "today" ran a day ahead every evening in the Americas (S4-1). Changing the value resets the demo at the next check (startup or hourly).
- `TRUST_PROXY=cloudflare`: when working out the client IP that rate limits key on, trust Render's load balancer, Cloudflare's published edge ranges, and internal (private) proxy addresses. Render routes public traffic through Cloudflare and its own proxies, and the earlier `TRUST_PROXY=true` (one hop) made visitors share a proxy address (S4-7). Forged `X-Forwarded-For` entries are ignored. On Render (where the platform sets `RENDER=true`), an unset or `true` value also means `cloudflare`, so a service whose Blueprint hasn't been synced is still correct. **To check it from outside:** `GET /api/health` returns `proxy: { trust, hops, resolvesVisitor }`, with no addresses; `resolvesVisitor` must be `true`. Also, the `pk` value in the `RateLimit-Policy` header must stay the same across one visitor's requests.
- `EMAIL_TRANSPORT=console`: until you add SMTP (`EMAIL_TRANSPORT=smtp`, `SMTP_URL`), password-reset and invitation emails appear in the service log, not in inboxes. Invitations still work, because the inviter copies the link from the app. The *Forgot password?* page says that email isn't set up (via `GET /api/meta`) instead of pretending to send a link.

**Monitoring.** `.github/workflows/uptime.yml` checks `/api/health` and the home page every 10 minutes. GitHub emails the repository owner when a scheduled run fails, and the requests keep the free instance awake, so visitors rarely hit a cold start. Browser errors are posted to `/api/client-errors` and appear in the Render log as `client error` lines. Server errors were already logged.

**Memory.** Measured in this configuration (production bundle, PostgreSQL attached, demo seeding plus repeated 2-year forecasts), the app peaks at about **200 MB** and settles around 120 MB, comfortably inside the free plan's 512 MB. Without `DATABASE_URL` it falls back to the *embedded* database inside the same process: about **390 MB** peak, nearly 300 MB at rest, which exceeds 512 MB under real use. If Render reports *"Ran out of memory (used over 512MB)"*, the service almost certainly has no database attached. Deploy through the Blueprint (which creates and wires PostgreSQL), or add `DATABASE_URL` from any Postgres provider.

**Production refuses to start without `DATABASE_URL`.** It logs why and exits. The embedded database lives on the instance disk, which Render wipes on every restart, deploy and wake-up, so accounts would silently disappear. Set `ALLOW_EMBEDDED_DB=true` only for a throwaway trial on a persistent disk. `/api/health` reports `"database":"postgres"` or `"embedded"`.

**Never rename the service or the database in `render.yaml` after launch.** Render matches Blueprint resources by name, so a renamed database is a new, empty one. The 2026-11-20 rename (`familypulse-db` → `synerpulse-db`) left every earlier account behind in the old database.

**Free-tier caveats** (check Render's current terms):
- Free web services **sleep when idle**; the first visit afterwards takes a little while.
- Free PostgreSQL databases are **time-limited**; upgrade the database plan to keep data, or point `DATABASE_URL` at an external Postgres with a lasting free tier (for example Neon or Supabase; use their connection string with `sslmode=require`).
- The free plan has **no persistent disk**, so uploaded receipts are lost on redeploy or restart. Use a paid plan with a disk (`UPLOAD_DIR`) or add S3 storage before relying on receipts.

To turn the demo off, set `DEMO_MODE=false` (the sample household stays until deleted).

**Current live deployment:** https://synerpulse.onrender.com, deployed from `main`, with the database created around 2026-11-20.
- **Upgrade or migrate the free database before it expires (about 2026-12-20).**
- The demo household was seeded in `UTC` (S4-1). Session 5 added `DEMO_TIMEZONE` (default `America/Los_Angeles`); the first start after deploying resets the demo into that zone.
- S4-6 and S4-7 (demo button hidden on the homepage; rate limits keyed on proxy IPs) are fixed in session 5. After deploying, verify them as described under *Preconfigured settings*.

The audit findings are in DEVELOPMENT_LOG.md → *Session 4*; the fixes are in *Session 5*.

## Build & run without Docker

```bash
npm ci
npm run build                       # web → apps/web/dist, API → apps/api/dist (tsup)
cd apps/api
export NODE_ENV=production DATABASE_URL=postgres://… APP_ORIGIN=https://app.example.com \
       WEB_DIST_DIR=../web/dist TRUST_PROXY=true EMAIL_TRANSPORT=smtp SMTP_URL=smtps://…
npm start                           # = node dist/migrate.js && node dist/index.js
```

**Verified on the development machine:**
- The production bundle served the SPA, service worker and manifest.
- The app ran under the production CSP with no console errors.
- Login worked.
- A **production-only** install (`npm ci --omit=dev --workspace=@synerpulse/api`, 129 packages) booted and handled registration (native Argon2 + database).

## Docker

```bash
docker compose up --build           # app on http://localhost:8080 with postgres:17
docker compose run --rm app node dist/seed.js --allow-production   # optional fictional demo data
```

`Dockerfile` is multi-stage: it builds everything, then a slim runtime with production dependencies only. It runs as the non-root `node` user, has a health check on `/api/health`, and applies migrations before starting.

> ✅ **Verified in CI.** The GitHub Actions `docker` job builds this image and smoke-tests `/api/health` and the web app on every push. The first run passed. (Docker isn't installed on the development machine.)

## Database
- Migrations are applied automatically at start (`dist/migrate.js`) and are safe to re-run.
- Schema changes: edit `src/db/schema.ts`, run `npm run db:generate -w @synerpulse/api`, commit the new SQL in `apps/api/drizzle/`.
- Back up before deploying migrations. There are no destructive migrations yet.

## Environment
See `.env.example` for every variable. In production you must set `DATABASE_URL`, `APP_ORIGIN`, the SMTP settings, `TRUST_PROXY` (behind a proxy), and a durable upload location. Never set `COOKIE_SECURE=false` outside local HTTP testing.

## Pre-launch checklist
- [ ] Docker image built and smoke-tested in CI (`/api/health`, sign-in, a page load)
- [ ] TLS, a custom domain, and `APP_ORIGIN` matching it
- [ ] Database backups and point-in-time recovery enabled; connection over TLS
- [ ] SMTP verified with a real password reset
- [ ] Receipts on durable, private storage
- [ ] Logs shipped to a log store (they are JSON in production and contain no request bodies)
- [ ] Uptime check on `/api/health`
- [ ] Security review and, if serving real users, a legal and privacy review (see SECURITY_AND_PRIVACY.md)
