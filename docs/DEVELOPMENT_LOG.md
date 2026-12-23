# Development Log

## Next session: start here

**State at session 7 (2026-11-28):** the sample household now uses invented names (*Session 7*). **Session 6:** v2.0 is **live** at https://synerpulse.onrender.com (Render free plan, `DEMO_MODE=true`). Session 6 added split expenses and settle-up, a weekly budget view, a spending calendar, budget projections, a forecast range for irregular income, life-event templates in the planner and spot illustrations (*Session 6* below). The deployed commit and its live check are recorded there.

What remains, in priority order:

1. **Finish the move to Supabase.** The Render free PostgreSQL expired around 2026-12-20 and the site has been down since. Set `DATABASE_URL` in Render to the Supabase project `synerpulse` (`docs/DEPLOYMENT.md` → *Database: Supabase*). Old accounts can only be recovered by upgrading `synerpulse-db` on Render before it is deleted, around 2027-01-03.
2. **Turn on real email (SMTP).** `EMAIL_TRANSPORT=console` means live password-reset emails never arrive. The reset page now says so (`/api/meta`), but a real user who forgets their password is still locked out.
3. **Product decision: future-dated entries.** Current balances and net worth include entries dated after "today", while the net-worth history up to today does not. Decide whether "current" should exclude them (show them as *scheduled*), then change the balance queries (`accounts/service.ts`, `finance/service.ts`) and the dashboard together.
4. **Logo decision.** The wordmark reads "PULSE" (the original FamilyPulse art), while the product is SynerPulse. Ask a designer; `brand/README.md` forbids redrawing it.
5. **Hardening, from SECURITY_AND_PRIVACY.md:** Postgres row-level security as defence in depth, email verification, optional 2FA, and a shared rate-limit store before running several instances.
6. **Features recorded as future work** (FEATURE_IMPLEMENTATION.md ⏳): edit-approval workflow, email and push delivery (a weekly summary email needs SMTP first), receipt OCR, PDF/Excel export, a bank aggregator behind `FinancialDataProvider`, multi-currency, dark mode, a per-visitor demo sandbox, and cloud storage for receipts. Ideas from session 6 not built yet: a money-flow (Sankey) view, goal timelines, notes on the net-worth chart, and a product preview on the sign-in page.
7. **Accessibility follow-up:** on narrow screens the dashboard is reordered with CSS `order` (tips before goals), so visual order differs from DOM and focus order for those cards. Consider restructuring the DOM if an audit flags it.

Housekeeping the user should know about:
- During screenshotting, a stray folder was created at `C:\c\Users\dangh\AppData\Local\Temp\claude\…\scratchpad\shots` (2 PNGs, caused by a Git Bash path conversion). Removing it was blocked by a safety check, so the user can delete `C:\c` manually.
- `npm audit` reports moderate advisories only in dev/build tooling: drizzle-kit's bundled esbuild, and glob/minimatch via workbox-build. These are not shipped to the runtime.

---

## Session 9 — 2026-12-22 (database moved off Render)
The Uptime workflow began failing on 2026-12-18 and has not passed since 2026-12-20. The dates match the 30-day limit of Render's free database (not confirmed in the Render dashboard).
- **Hosting:** `render.yaml` no longer creates a Render database; `DATABASE_URL` is a dashboard secret pointing at a free Supabase project. Public Data API access to new tables was revoked there before any table existed.
- **Connection string:** plain `sslmode=require` is refused by Supabase's pooler with the current `pg` driver. Checked: it needs `&uselibpqcompat=true`.
- **API:** `db/client.ts` now handles errors on idle connections. Before, a dropped connection was an unhandled event that ended the process.
- **Folder:** the project moved to `C:\Projects\synerpulse`.

---

## Session 8 — 2026-11-28 (one demo button per role)
The sign-in page offered one demo button (the owner) although the sample household has four roles. It now has four: **Owner** (Merriwyn: full access), **Admin** (Pellan: budgets, bills, accounts and members), **Contributor** (Lunetta: adds entries, edits only Groceries and Dining out) and **Viewer** (Lirien: reads and comments). Visitors can see how permissions change the app.
- **API:** `GET /api/demo` adds `accounts` (role, name, email and a one-line summary), built from `SAMPLE_USERS`; `email` stays for older clients. Demo sign-ins were already exempt from the login limiter (all `*@sample.synerpulse.test` addresses).
- **Web:** `DemoCard` in `AuthPages.tsx` is a 2×2 grid of role buttons (one column under 380 px), and each shows "Signing in…" while it works.
- **Fixed on the way:** the sign-in page had no `h1` on phones, because the brand panel holding it was `display: none` (axe `page-has-heading-one`). The panel is now visually hidden but kept for screen readers.
- **Verification:**
  - API: 141 tests on both drivers (new: four role sign-ins).
  - Playwright: 19 tests (new: four buttons, and the Viewer signs in without "Add entry").
  - axe: clean on the sign-in page, desktop and iPhone. Contributor and Admin buttons sign in with those roles.

---

## Session 7 — 2026-11-28 (invented names for the sample data)
The sample household used real-world names: the people were Mary Okafor, Power Lin, and Luna and Liam Okafor-Lin. Some institutions and merchants were real businesses or stock example names ("Northwind" is Microsoft's classic sample company; Harbor Credit Union, FreshMart and Brightline are real businesses). Everything was renamed to invented names.

| Role | Now | Sign-in |
|---|---|---|
| Owner (parent) | Merriwyn Fenwhistle | `merriwyn@sample.synerpulse.test` |
| Admin (partner) | Pellan Sorrelind | `pellan@sample.synerpulse.test` |
| Contributor (teen, Groceries and Dining out only) | Lunetta Fenwhistle-Sorrelind | `lunetta@sample.synerpulse.test` |
| Viewer (child) | Lirien Fenwhistle-Sorrelind | `lirien@sample.synerpulse.test` |

- **Household:** *Fenwhistle-Sorrelind Household* (`SAMPLE_HOUSEHOLD_NAME` in `seed.ts`). The password is unchanged.
- **Institutions:** Saltmarsh Credit Union, Larkspire Card, Tallowbrook Brokerage, Fernlight Bank, Cinderlane Auto.
- **Merchants:** Greenhollow Market, Tumblecorn Co-op, Brightbarrow Mart, Marigold Hearth, Noodlewick 88, Pebblecove Pizza, Taqueria Solvane, Bluewren Café, Northmere Fuel. Clients: Ottergate Design Co., Glimmerfield Media, Quillstone Labs.
- **Earlier log entries** were updated to the new names, so the log doesn't keep the old ones. `Prompt.md` (the original brief) is unchanged.
- **Deploying:** `ensureDemo` re-seeds a demo whose household name differs from `SAMPLE_HOUSEHOLD_NAME`, so the live demo switches at the next start, not at the next daily reset (tested). Visitors can't rename the demo household, so they can't trigger this.
- **Verification:**
  - API: 140 tests pass on both PGlite and node-postgres.
  - Web unit tests: 8 pass (the initials test now expects "MF").
  - Playwright: 18 pass.

 (new features: split & settle, weekly view, spending calendar, forecast range, illustrations)
The three groups recommended at the end of session 5, all grounded in the paper or its evaluation.

### What was built
| Feature | Why (paper) | API | Web |
|---|---|---|---|
| **Split expenses & settle up** | Interviews: shared costs were settled "in a spreadsheet and WhatsApp"; the roommate and co-parent personas that single-user tools ignore | New tables `transaction_splits` and `settlements` (migration `0002`). `modules/splits`: `GET/PUT/DELETE /transactions/:id/split`, `GET /balances`, `POST/DELETE /settlements`. Balances are derived, never stored, and always sum to zero; suggestions settle largest debt → largest credit (at most n−1 payments). Only expenses on shared accounts can be split. Changing an expense's amount or type removes its split, and the history says so. Participants are notified. | Entry drawer: a **Split** tab (who paid, who shares, *Split equally* to the cent, "adds up" check). Household → **Split & settle**: who owes whom, suggested payments with *Record*, split-expense log, settle-up log. Ledger rows show a split marker. |
| **Weekly budget view** | Evaluation: households wanted "weekly as well as monthly views" | `GET /budget-week?date`: each day carries its month's budget ÷ days in that month (exact across a month boundary). Categories paid by a scheduled bill are left out and counted. | Budget → **Month \| Week** switch with week arrows, pace tick, "more/less than last week". |
| **Spending calendar** | "When does the money go out?" (forecasting literacy) | `GET /calendar?month&scope`: daily spending, income and entry count; bills and income paid and still scheduled; typical daily spend over the 3 months before. | Budget → **Spending calendar** heat map (`components/SpendingCalendar.tsx`): Monday first, weekly totals, bill and income dots, day details linking to `/ledger?from&to`, table view. |
| **Budget projection** | Pre-commitment nudges | none (computed from `monthElapsedBp`) | Hatched "where this pace ends the month" segment on each budget bar, "on pace for $X", and a month-end projection under the total. |
| **Forecast range** | Forecasting for volatile, gig-worker income | `POST /forecast` returns `lowIncome`: the shown projection again with irregular income at its stated minimum. | Planner: a shaded band on the chart, a legend swatch, tooltip line, table column and an explanation. |
| **Life-event templates** | Progressive disclosure for forecasting novices | none (built from existing adjustment kinds) | Planner: *Lose a job for two months*, *A new baby*, *Move somewhere cheaper*, *Start a side income*. Each adds ordinary, editable changes. |
| **Spot illustrations** | Visual polish recommended in session 5 | none | `components/illustrations.tsx`: 9 original line drawings in the brand palette, used by `<EmptyState art>` on the ledger, budget, goals, bills, notifications, planner and split screens. |

Deploying: migration `0002` is additive. A live demo seeded before this session has no splits or settlements, so `ensureDemo` re-seeds it at startup (tested), and visitors see the feature at once.

Demo data: the seed adds three splits (the brake repair 50/50 between Pellan and Merriwyn; the two latest dinners three ways, paid by Merriwyn) and one $40 settle-up from Pellan to Merriwyn. Hand-checked balances: Pellan +$278.98, Lunetta −$70.11, Merriwyn −$208.87 (sum 0).

### Bugs found and fixed while building
- **Calendar colour scale flattened by rent.** Scaling to the busiest day made the $2,400 rent day the only dark cell and every other day the same pale green. The top of the scale is now the larger of the 90th-percentile day and twice the median day; big days cap at the darkest shade, and the legend states the cap.
- **Typographic quotes broke Bash heredocs** (as CLAUDE.md warns). Edits containing ’ or “ ” go through script files written with the Write tool.

### Verification
| Suite | Result |
|---|---|
| `packages/shared` | 41 passed |
| `apps/api` (PGlite) | 139 passed (new `features6.test`: 10 tests for splits, balances, settlements, calendar, weekly budget, forecast range; plus a demo re-seed test) |
| `apps/api` (`test:pg`, node-postgres) | 139 passed |
| `apps/web` unit | 8 passed |
| Playwright (desktop, iPhone 13, Pixel 7, iPad Mini) | 18 passed (new `features.spec`: split → Split & settle, record a settle-up, week view + calendar, life-event template + range) |
| ESLint, `tsc`, web and API builds | clean / success |
| Local production build in demo mode, axe on every new screen (budget month and week, planner, Split & settle, split tab, split editor) | 0 violations; no horizontal overflow on iPhone 13; no page errors |

### Deployed
- `ea8930e` pushed; Render auto-deployed it (new bundle live at 04:18 UTC). At startup the old demo had no splits, so it was re-seeded with the sample splits.
- **Live check:** the 17 session-5 checks all pass, plus 11 session-6 checks:
  - Balances: 3 sample splits and 1 settlement, summing to zero; suggestions Merriwyn→Pellan $208.87 and Lunetta→Pellan $70.11.
  - Calendar: 30 days and 8 bills. Weekly budget: lines present, bill categories left out. Forecast: `lowIncome` present.
  - axe: no violations on Budget, Planner and Split & settle. No page errors.
- **Portfolio:** the SynerPulse 2.0 section on henglongdang.github.io/home/research-finance.html now covers these features (commit `196b130` in `home`).

---

## Session 5 — 2026-11-28 (fixing the live-audit findings)
Every bug and improvement from Session 4 is fixed in code, except the logo decision, which is a designer's call (`brand/README.md` forbids redrawing). A user-reported sign-in problem was also investigated (below).

### Fixes
| ID | Fix | Where | Test |
|---|---|---|---|
| S4-1 | `DEMO_TIMEZONE` (default `America/Los_Angeles`, set in `render.yaml`) seeds the demo household. When the configured zone differs from the existing demo's, the demo resets at the next check, so the fix applies on deploy. | `config.ts`, `db/seed.ts` (`seed(db, { timezone })`), `modules/demo/service.ts` | `demo.test` |
| S4-2 | "Joined" is the instant's date in the household's zone (`todayInZone(tz, new Date(joinedAt))`). | `HouseholdPage.tsx` | audit (May 1, not Nov 29) |
| S4-3 | `dropRepeatedCategoryTips()`: a "higher than usual" tip is dropped when the same category already has an over-budget or near-limit tip. | `insights/service.ts`, `dashboard/routes.ts` | `insights.test` |
| S4-4, S4-13 | `public/robots.txt` and `public/favicon.ico` (a PNG-in-ICO built from the existing 32 px icon). The server answers any path ending in a file extension with a plain 404 instead of the app's HTML. The service worker's navigation fallback skips those paths too. | `app.ts`, `vite.config.ts` | `web.test` |
| S4-5 | The seed back-dates `household_members.joined_at` to the opening date. | `seed.ts` | `demo.test` |
| S4-6 | The demo card is hidden only for invitation links (`!from?.startsWith('/invite/')`). | `AuthPages.tsx` | e2e `public.spec` |
| S4-7 | `TRUST_PROXY` now accepts a hop count or `cloudflare`: hop 0 (Render's load balancer) plus any Cloudflare edge range (Node's `net.BlockList`, no new dependency), which resolves to the real visitor. Forged entries sit to the left of the visitor's address and are never reached. The login limiter counts **failed** attempts only, and the public demo account is exempt in demo mode. `render.yaml` sets `TRUST_PROXY=cloudflare`. | `lib/proxy.ts`, `lib/rateLimit.ts`, `app.ts` | `proxy.test`, `ratelimit.test` (15 demo sign-ins in a row; wrong demo passwords don't lock it; real accounts still lock) |
| S4-8 | `--good-600` is `#187a39` (4.76:1 on badges, was 4.46:1). | `tokens.css` | axe |
| S4-9 | Links inside running text are underlined. | `base.css` | axe, e2e |
| S4-10 | The household switcher is named by its visible text (plus a hidden "Switch household:" prefix). The avatar button is "MF, account menu". | `AppShell.tsx` | axe |
| S4-11 | The sign-in pages have a `<main>`, and the demo notice is a labelled region. | `AuthPages.tsx`, `AppShell.tsx` | axe, e2e |
| S4-12 | Card-header links, action-row links, `<summary>` and `.link-btn` are at least 24 px tall. | `components.css` | audit (no targets < 24 px) |
| S4-14 | Opening the app without a connection shows *You're offline*. It explains that financial data is never stored on the device, counts the entries waiting to sync, and reloads itself on `online`. The user guide was reworded. | `components/OfflineStart.tsx`, `App.tsx`, `USER_GUIDE.md` | e2e `public.spec` |
| S4-15 | The card payment on the 20th pays the statement balance (owed through the day before), so the card carries a realistic balance. An extra PRNG draw keeps every other seeded amount unchanged. "Fortnite crew pack" became "Game add-on pack" from "PixelForge Games". The near-limit title is "Groceries is close to its limit". | `seed.ts`, `insights/service.ts` | `demo.test` |

### Improvements
- **Link previews:** Open Graph and Twitter tags in `index.html`, plus `public/og-image.png` (1200×630). The image is rendered from the existing mark (not redrawn) and the app's own fonts. The API fills the public origin into the tags when it serves the page (`__SYNERPULSE_ORIGIN__`); the dev server uses `http://localhost:5173`. The image is not precached by the service worker.
- **Monitoring:** `.github/workflows/uptime.yml` checks `/api/health` and the home page every 10 minutes. A failure emails the repo owner, and the pings keep the free instance awake, so cold starts are rare. Browser errors are reported to `POST /api/client-errors` (message, short stack and path only; production builds only; at most 5 per page). A new `ErrorBoundary` shows a reload option instead of a blank page.
- **Unread badge:** the dashboard now awaits its (throttled) alert sweep before responding, and the web app refetches the badge after each dashboard load.
- **Headers:** `X-Frame-Options: DENY`.
- **Income KPI:** a $0 week shows "$X the week before" in a neutral colour instead of a red "−100 %".
- **Password reset without email:** `GET /api/meta` → `{ emailDelivery }`. When production has no SMTP, *Forgot password?* says so instead of pretending to send a link.
- **README:** links the live demo.

### User report: "I registered, but next time sign-in said I have no account"
**Investigation (live site):**
- I registered a labelled throwaway account at 02:11 UTC and signed in at once (200).
- I left the site idle for 21 minutes until Render put it to sleep. The next request took **27 s**, a real cold start.
- The account still signed in (200), and the demo's seed time was unchanged. So today's live site keeps accounts across sleep and restart. The probe account was then deleted.
- The code path is also sound. Email is trimmed and lowercased on both register and sign-in, and the password is compared exactly; a new `auth.test` case covers signing back in from another device with different email casing.
- The sign-in error is deliberately the same for "no such account" and "wrong password" (so nobody can probe which emails exist). That explains the wording, but not a lost account.

**Most likely cause: the database was replaced on 2026-11-20.** Commit `8221c2e` (*Rename product to SynerPulse*) renamed the Blueprint's service (`familypulse` → `synerpulse`) and database (`familypulse-db` → `synerpulse-db`). Render matches Blueprint resources by name, so a renamed database is a **new, empty** database. DEPLOYMENT.md already noted "database created around 2026-11-20". Any account registered before then is in the old `familypulse-db`, if it still exists in the Render dashboard; the old `familypulse.onrender.com` now returns Render's 404. Earlier still, while the service ran without `DATABASE_URL` (the OOM episode in session 3), accounts lived on the instance's disk and vanished on every restart. **Locally**, `npm run dev` and `npm run demo` use separate databases, and `npm run demo:reset` erases accounts registered in demo mode.

**Fixes and safeguards:**
- **Production refuses to start on the embedded database** unless `ALLOW_EMBEDDED_DB=true` (CI's throwaway Docker smoke test sets it). On Render a failed start keeps the previous deploy live, which beats silently losing accounts.
- **`/api/health` reports `database: "postgres" | "embedded"`**, and the uptime workflow fails, which emails the owner, if the live site isn't on PostgreSQL.
- `render.yaml` carries a warning never to rename the service or database after launch.
- `npm run demo` and `npm run dev` print which database new accounts go into.
- **The same loss will happen again when the free database expires (~2026-12-20)** unless it is upgraded or moved (item 2 in *Next session*).

### Not done (needs the owner)
- **Logo wordmark** reads "PULSE". This is a designer decision.
- **SMTP provider** and **database plan:** both need accounts. See *Next session*.
- **Future-dated entries in "current" balances:** a product decision, still open.

### Verification
| Suite | Result |
|---|---|
| `packages/shared` | 41 passed |
| `apps/api` (PGlite) | 124 passed (was 80 at session 2; new: `proxy`, `web`, `insights`, plus additions to `auth`, `demo` and `ratelimit`) |
| `apps/api` (`test:pg`, node-postgres) | 124 passed |
| `apps/web` unit | 8 passed |
| Playwright (desktop, iPhone 13, Pixel 7, iPad Mini) | 14 passed (new `public.spec`: homepage demo button, landmarks and links, offline start) |
| ESLint, `tsc`, web and API builds | clean / success |
| Local production build in demo mode, re-running the Session 4 audit script | axe: **0 violations** on the sign-in page and all 8 app pages, desktop and iPhone (was 2–3 per page). Demo button visible on `/` and after a reload. Demo zone `America/Los_Angeles`, Rent "In 3 days", members joined May 1. 12 demo sign-ins in a row → all 200. Three forged visitors behind one Cloudflare edge → three different rate-limit keys. `robots.txt` and `favicon.ico` 200, `sitemap.xml` 404, `X-Frame-Options: DENY`. |

### Deployed
- **`715e6bd`** (rebased onto the owner's README and license commits, then pushed). CI was green: checks, E2E on 4 devices, and the Docker smoke test. Render auto-deployed it, and 15 of 17 live checks passed. The two that failed: one visitor still got three rotating rate-limit keys.
- **`0ee6464`**: the live chain turned out to be **4 hops** (visitor → Cloudflare → an internal Render proxy → load balancer → app), so `cloudflare` mode now also trusts private infrastructure addresses. On Render, an unset or `true` `TRUST_PROXY` now means `cloudflare`, so a Blueprint sync is no longer needed. `/api/health` reports `proxy: { trust, hops, resolvesVisitor }` without addresses.
- **Live verification after `0ee6464`:** **17/17 checks** passed (scratchpad script `verify-live.cjs`):
  - Health is on PostgreSQL, and the proxy summary reads `cloudflare`, 4 hops, `resolvesVisitor: true`.
  - One visitor gets one rate-limit key over 10 requests, and a forged `X-Forwarded-For` changes nothing.
  - `robots.txt`, `favicon.ico` and `og-image.png` return 200; `sitemap.xml` and `nope.txt` return 404.
  - `X-Frame-Options: DENY`, link-preview tags carry the live origin, and `/api/meta` reports `emailDelivery:false`.
  - Demo sign-in isn't counted by the login limiter. The demo is in `America/Los_Angeles`, members joined May 1, the card owes $1,185.85, and no tip repeats a category.
- **Live browser re-audit:**
  - axe finds **0 violations** on the sign-in page and all 8 app pages, desktop and iPhone.
  - The demo button shows on `/`, `/ledger` and after a reload.
  - No mobile tap target is under 24 px.
- Throwaway probe accounts: the one used to test persistence was deleted (sign-in now returns 401).

**Environment note:** `node_modules/@synerpulse/*` still linked to the project's old folder name (`FamilyPulse_v2.0`), so nothing resolved (`Cannot find module '@synerpulse/shared'`). `npm ci` re-linked them. Repeat it after renaming or moving the folder.

---

## Session 4 — 2026-11-28 (live-site audit)
Audited https://synerpulse.onrender.com with headless Chromium (Playwright from this repo). The run covered desktop at 1366×900 and an iPhone 13 emulation, plus API probes with curl. Every app page was checked through the one-click demo sign-in: dashboard, ledger, budget, planner, household, activity, notifications and settings. Nothing was written to the live database apart from demo sign-in sessions. Registration, password reset, invitations, CSV import and edits were **not** exercised, so no real accounts were created and the shared demo was left as it was.

### What works
- **Health and speed.** `/api/health` returns `{"ok":true}` in ~0.25 s when warm. Pages settle in 1.5–2 s, and demo sign-in takes 0.2–0.4 s.
- **Errors.** No console errors or page errors on any page, on either device. The only aborted requests were superseded fetches during navigation.
- **Layout and labelling.** No horizontal overflow on any page, on desktop or mobile. Every control has a label, and every image has alt text. The skip link is the first Tab stop.
- **Add-entry dialog.** Focus moves into the dialog, empty submits show inline validation, and Escape closes it. Search filters the ledger.
- **Security headers.** CSP, HSTS, `nosniff`, COOP/CORP and `referrer-policy` are set. The CSRF guard rejects POSTs without `X-Requested-With`.
- **Caching and compression.** Hashed assets are served with Brotli and `immutable` caching. The main bundle is 31 kB compressed.
- **Demo protection.** Settings shows the locked-demo notice. The demo was last reset at 2026-11-29T01:46Z, and the 24 h reset-by-age works.

### Bugs
| ID | Severity | Finding | Cause and fix |
|---|---|---|---|
| S4-1 | Medium | **The live demo household is in UTC** (`GET /api/auth/me` → `"timezone":"UTC"`). After ~4 pm Pacific, the demo's "today" is already tomorrow. The net-worth chart ends on Nov 29 while it is Nov 28 in LA; Rent on Dec 1 shows "In 2 days" instead of 3; and "3 % of the month left" is a day ahead. The add-entry form defaults to the *browser's* date (Nov 28), so the household and the form disagree. | `SAMPLE_TIMEZONE` in `apps/api/src/db/seed.ts` takes the server's zone, which is UTC in the Docker image. Read a `DEMO_TIMEZONE` env var (default `America/Los_Angeles`), set it in `render.yaml`, and let the next reset pick it up. |
| S4-2 | Low | **The members list shows "Joined Nov 29"** in the evening, Pacific time. | `HouseholdPage.tsx:130` uses `m.joinedAt.slice(0, 10)`, which is the UTC calendar date of a timestamp. Format the instant in the household's zone instead. It is the only `…At.slice(0, 10)` in the web app. |
| S4-3 | Low | **Smart tips repeat the same category.** "Entertainment is over budget" and "Entertainment spending is higher than usual" both appear, so tips take up more space than they need. | Suppress the "higher than usual" tip for any category that already has an over-budget or near-limit tip. |
| S4-4 | Low | **`/robots.txt`, `/sitemap.xml` and unknown paths return the SPA's HTML with status 200** (soft 404). Crawlers treat the HTML as an invalid robots file. | Add `apps/web/public/robots.txt`. Optionally, have the server return 404 for unknown non-route paths that contain a dot. |
| S4-5 | Cosmetic | **Demo members always appear to have joined on the reset day.** The seed back-dates activity and comments, but not `household_members.joined_at`. | Back-date `joined_at` to the seed's opening date. |

### Operational risks (live deployment)
- **Free database expiry, about 2026-12-20.** See *Next session*, item 1. This is the most urgent item.
- **Password reset doesn't work for real users.** `EMAIL_TRANSPORT=console` sends reset emails only to the Render log. Configure SMTP (for example Resend or Postmark), or hide "Forgot password?" until it is set up.
- **Cold starts.** The free web service sleeps after ~15 minutes idle, so the next visitor waits roughly 30–60 s on a blank page. Options: an external uptime ping on `/api/health` (750 free instance-hours a month cover one service running all the time), a paid instance, or a lightweight "waking up" page.
- **Receipts don't persist.** The free plan has no persistent disk, so uploaded receipts are lost on every redeploy or restart (already noted in DEPLOYMENT.md).
- **The demo is shared and writable.** Any visitor can add entries that other visitors see until the next reset. This is intended, but a reset interval shorter than 24 h, or a per-visitor sandbox household, would keep the demo tidier.

### Improvements
- **Branding.** The logo wordmark reads "PULSE" (the fused F·P of the original FamilyPulse art), while the product is now **SynerPulse** everywhere else. This needs a designer's decision, because `brand/README.md` forbids redrawing the logo.
- **Link previews.** `index.html` has no Open Graph or Twitter meta tags (`og:title`, `og:description`, `og:image`), so shared links show no preview card.
- **README.** It doesn't link the live site yet. Add "Live demo: https://synerpulse.onrender.com".
- **Monitoring.** Add an uptime check and error tracking (for example Sentry, or log alerts), as listed on the DEPLOYMENT checklist.
- **Unread badge.** The bell badge showed 1 right after demo sign-in while the API reported 5 unread notifications. Alerts are generated while the dashboard loads, so the count lags until the next refetch. Invalidate the notifications query after the dashboard loads. (Low confidence; seen once. **Not reproduced in the follow-up pass:** badge 5, API 5.)
- **Headers.** `X-Frame-Options: SAMEORIGIN` (Helmet's default) is weaker than the CSP's `frame-ancestors 'none'`. This is harmless, but set it to `DENY` for consistency.

### Follow-up pass (same evening, ~6 pm Pacific / 02:00 UTC)
This pass re-checked the findings above, then went into areas the first pass didn't reach:
- **Entry points:** how visitors arrive (the homepage, deep links and reloads), with demo sign-in through both the button and the form.
- **Rate limiting:** the live rate-limit headers, plus a forged `X-Forwarded-For` header.
- **Accessibility:** an axe-core 4.14 scan (WCAG 2.0/2.1/2.2 A and AA, plus best practice) of the sign-in page and all 8 app pages, on desktop and iPhone 13. Mobile tap targets were measured.
- **Offline and edge cases:** an offline reload, unknown routes, and API error handling.
- **Demo data:** read through the API.

Two demo sign-ins were used. Nothing else was written to the live site, and the scripts stayed outside the repo.

**Re-verified (still present):**
- **S4-1:** `timezone: "UTC"`. At 18:02 PST on Nov 28, Rent on Dec 1 read "In 2 days" and the chart ended on Nov 29.
- **S4-2:** all four members show "Joined Nov 29, 2026".
- **S4-3:** "Entertainment is over budget" and "Entertainment spending is higher than usual" both still appear.
- **S4-4:** robots, sitemap and unknown paths still return the SPA's HTML with status 200.

**Also works:**
- **Navigation.** Deep links come back after a form sign-in (`/budget` → sign in → `/budget`). An unknown route while signed in goes to the dashboard. Every route sets its own `<title>` (for example "Budget · SynerPulse").
- **Keyboard.** Tab order starts with the skip link, then the logo, then the nav, all with a visible 2 px outline.
- **API errors.** Malformed JSON returns a clean 400. Unknown `/api/*` paths return a JSON 404. A CORS preflight from a foreign origin gets no `Access-Control-Allow-*` headers.
- **Session cookie and IPs.** The session cookie is `__Host-`, `HttpOnly`, `Secure` and `SameSite=Lax`. A forged `X-Forwarded-For` is **not** honoured.
- **Warm load.** TTFB is ~0.1–0.15 s, DOMContentLoaded ~0.4 s, and the first load transfers ~250 kB.

#### New bugs
| ID | Severity | Finding | Cause and fix |
|---|---|---|---|
| S4-6 | **High** | **The demo button is hidden on the homepage.** Opening `https://synerpulse.onrender.com/` (or any shared app link) redirects to `/login` without "Explore the demo household". It appears only when `/login` is opened directly. Reloading the page doesn't help: the browser keeps the redirect's history state on a same-URL reload. Most visitors (README links, word of mouth) therefore never see the demo. | `App.tsx:59` redirects every signed-out path with `state.from`, including `/`, and `AuthPages.tsx:162` renders `{!from && <DemoCard />}`. That condition was meant to hide the demo only for invitation links. Change it to `!from?.startsWith('/invite/')` (or skip `from` when the path is `/`). Add an E2E test: visit `/`, expect the demo button. |
| S4-7 | **High** | **Rate limits are keyed on Render's proxy IPs, not on visitors.** Over 8 consecutive requests from one client, the `RateLimit-Policy` partition key (`pk`, a hash of the limiter key) rotated between **3 values**. So `req.ip` is the address of an intermediate proxy (Cloudflare or Render), and all visitors share a few buckets. Consequences: **(a)** the login limit (10 per 15 min, keyed by IP + email) counts *successful* sign-ins too (`r=9` after one success), so roughly 30 demo sign-ins per 15 min *site-wide* make the demo button answer "Too many sign-in attempts"; **(b)** anyone can lock a real user out of sign-in for everyone, not just from their own network, with ~30 wrong passwords; **(c)** the 300/min API limit is shared by everyone behind the same proxy. On the positive side, a forged `X-Forwarded-For` didn't change the key, so the limits can't be bypassed. | `app.ts:30` sets `trust proxy` to `1`, but Render routes traffic through more than one proxy hop. First, log `req.ips` and `X-Forwarded-For` once in production to count the hops. Then make `TRUST_PROXY` accept a hop count (for example `2`), or key on a client-IP header that Render's edge overwrites (only once confirmed it can't be forged). Also give the login limiter `skipSuccessfulRequests: true`, and exempt the public demo email from it (its password is published, so brute-force protection is pointless). Note: DEPLOYMENT.md previously claimed client IPs were correct. |
| S4-13 | Low | **`/favicon.ico` returns the SPA's HTML** (200, `text/html`), like S4-4. Browsers, bookmark managers and crawlers request it whatever the `<link rel="icon">` tags say. | Add `apps/web/public/favicon.ico` (from the existing 32 px icon) alongside the `robots.txt` fix. |
| S4-14 | Low | **An installed app opened offline shows only "Couldn't load this / You appear to be offline".** The offline outbox works only if the app was already open when the connection dropped. USER_GUIDE.md says "Offline? You can still add entries", which overpromises. | The shell loads from the service worker, but `/api/auth/session` fails, so `App.tsx` renders `ErrorState`. Either keep a minimal non-financial identity (user and household IDs, names) to allow the add-entry form offline, or reword the guide to "if the app is already open". |
| S4-15 | Cosmetic | **Demo data realism.** The Family Visa card carries a *credit* balance (+$165.99, "0 % of limit used"), so it counts as an asset. The seed also uses a real trademark ("Fortnite crew pack") although it is described as entirely fictional. Tip titles are inconsistently capitalised ("…limit in groceries" vs "Entertainment is over budget"). | In `seed.ts:247`, base the monthly card payment on the statement balance instead of a random $900–1,400. Rename the purchase at `seed.ts:245` to something fictional. Drop `.toLowerCase()` at `insights/service.ts:46`. |

#### Accessibility (axe-core; each is WCAG AA unless noted)
| ID | Severity | Finding | Fix |
|---|---|---|---|
| S4-8 | Medium | **`.badge-good` contrast is 4.46:1** (needs 4.5:1): `#1a7f3c` on `#e3f5e8` at 12 px. Seen on Budget (7 badges) and Settings ("This device", "Available"). | In `tokens.css:36`, darken `--good-600` slightly: `#187a39` gives 4.76:1 on the badge and 5.41:1 on white. Check the charts that use the token. |
| S4-9 | Medium | **Inline links are distinguishable by colour only** (`link-in-text-block`): `#3048fd` vs the muted text `#56685d` is 1.01:1 in luminance, with no underline. Seen on "Create an account" (sign-in page) and "Settings" (notifications page). | In `base.css:51`, underline links inside running text (for example `p a, .small a { text-decoration: underline }`). Nav and button-style links can stay as they are. |
| S4-10 | Low | **Accessible name doesn't contain the visible text** (`label-content-name-mismatch`, WCAG 2.5.3). The household switch (`AppShell.tsx:123`, `aria-label="Household: …"`) shows "Owner · 4 members" too, and the avatar button is labelled "Account menu" while showing "MF". Speech-input users who say what they see won't hit them. | Drop the `aria-label` on the switch and let its content name it, or start the label with the visible text. For the avatar, use `aria-label="Account menu, Merriwyn Fenwhistle"` and hide the initials with `aria-hidden`. |
| S4-11 | Low | **Landmarks** (best practice): the sign-in and register pages have no `<main>` (`AuthLayout`), and the demo `.sample-bar` sits outside every landmark. | Wrap the form column of `AuthLayout` in `<main>`, and move the sample bar into the `<header>`, or give it `role="region"` with a label. |
| S4-12 | Low | **Small tap targets on mobile** (WCAG 2.2 *Target size, minimum*, 2.5.8). On the iPhone 13 dashboard, "Details", "Open planner", "All goals", "Manage", "All bills" and each tip's "Review" are 20 px tall, and "Review" sits right beside "How we worked this out". | Give `.link-btn` and card-header links `min-height: 24px` (44 px is better on touch) and add spacing between the two tip actions. |

#### More improvements
- **Income KPI tone.** "Income · last 7 days: $0, ↘ 100 % vs. prior week" shows in red every other week for a household paid biweekly. Compare against the same span last month, or show "No income this week" in a neutral colour.
- **Test the public entry points.** Add E2E tests for "`/` shows the demo button" and "demo sign-in succeeds 15 times in a row", so S4-6 and S4-7 can't come back.
- **Measure cold starts.** This pass ran warm. Time a cold start (`curl` after more than 15 min idle) and record it before choosing between an uptime ping, a paid instance and a "waking up" page.

---

## Session 3 — 2026-11-20 (publishing)
- **GitHub:** public repo `henglongdang/synerpulse_v2.0`. Before the first push, history was rewritten to drop the paper PDFs (publisher copyright); the slides and wireframes are kept. **Mistake and fix:** `git filter-branch` also deleted the two PDFs from the working folder. They were restored immediately from the pre-rewrite objects, with identical content hashes, and a full backup bundle was kept. Doc references to old commit hashes were updated; commit `4edd973`'s message still cites the pre-rewrite `17615ac` (now `cdc05d0`).
- **First CI run: all green**: checks, E2E on 4 devices, and the **Docker image build + smoke test** (the first real verification of the Dockerfile).
- **Run modes:** `npm run dev` (blank DB) vs `npm run demo` / `demo:reset` (separate DB with the sample household), via `scripts/dev.mjs`.
- **Public website support:** a `render.yaml` blueprint (web service from the Dockerfile + PostgreSQL) and a README "Deploy to Render" button. `APP_ORIGIN` falls back to `RENDER_EXTERNAL_URL`. `DEMO_MODE` seeds the demo at startup and resets it **by age** (hosts sleep idle services, so a timer alone would not fire). `forbidDemo` locks shared demo accounts against account- and household-level changes. The sign-in page has an "Explore the demo household" button, and the demo banner offers "Create your own account".
- Verified on a local production build in demo mode: the demo card, one-click demo sign-in, the locked-settings notice, and a fresh visitor registration, with no console errors. New `demo.test.ts` (14 tests).

---

## Session 2 — 2026-11-19 (evening)

### Done
| Item | Result |
|---|---|
| API production bundle | `tsup.config.ts` with entries `index`, `migrate` and `seed`; `npm start` migrates, then serves. Smoke-tested: the SPA, service worker and manifest are served; JSON 404s; login; security headers. The built app ran in Chromium under the production CSP with **no console errors**, and the service worker registered. |
| Production-only install | A simulated Docker runtime stage (`npm ci --omit=dev --workspace=@synerpulse/api`: 129 packages, 65 MB) booted and handled registration (native Argon2 + DB). |
| Docker | Multi-stage `Dockerfile` (non-root user, healthcheck, migrate-then-start), `docker-compose.yml` (app + postgres:17), `.dockerignore`. **Not built here**; the CI `docker` job does it. |
| Postgres driver verification | `npm run test:pg` runs the whole API suite through **node-postgres over the real wire protocol** (PGlite via `pglite-socket`, pool of 1). 80/80 pass. Raw `min(date)` aggregates were cast to `::text` for driver-independent typing. |
| Docs | API, ARCHITECTURE, DATABASE_SCHEMA, SECURITY_AND_PRIVACY, DESIGN_SYSTEM, DEPLOYMENT, USER_GUIDE (+ the README update). |
| Bundle | `@synerpulse/shared/client` (no Zod in the browser) plus vendor chunks: app code 96 kB / 31 kB gzip (was one 531 kB chunk). |
| Polish | On small screens the dashboard shows tips and bills before goals and accounts; seeded activity and comments are back-dated to their entries. |
| CI | `.github/workflows/ci.yml`: checks, then E2E and Docker. |

### Bugs found and fixed
- **Household "today" was UTC.** After ~4 pm Pacific the server already treated it as tomorrow: budget month, "due in N days", alerts, forecast start, and date validation (east of UTC, today's date was rejected as "future"). Fixed with `households.timezone` (migration `0001`), auto-detected from the creator's browser and editable in Household → Settings, plus `householdToday(h)` / `todayInZone()`. The seed uses the machine's local zone.
- **Zod 4 `.partial()` keeps `.default()`s** (confirmed with a probe). Partial PATCHes silently reset fields:
  - renaming a household reset **currency → USD**;
  - archiving or unarchiving a goal reset its **icon and planned monthly amount → 0**;
  - pausing a bill reset **autopay → false**.

  All update schemas are now written out explicitly, with regression tests in the shared and API suites.
- **Orphaned dev servers on Windows.** Stopping a background shell left the child `node` processes running. They held the Argon2 `.node` file (blocking `npm ci`) and stale ports (one E2E failure). They are now cleaned up by command line (see CLAUDE.md).
- **jest-dom matchers missing when tests run via `npm run -w`.** On Windows, a drive-letter casing difference loaded a second Vitest copy. The setup file now calls `expect.extend(matchers)` itself. *Correction:* commit `cdc05d0` blamed `sideEffects:false`; that was wrong, and `4edd973` records the real cause.
- An aborted `npm install` left `node_modules` inconsistent (`npm ls` crashed). Recovered with `npm ci`.

### Verification (end of session 2)
| Suite | Result |
|---|---|
| `packages/shared` | 41 passed |
| `apps/api` (PGlite driver) | 80 passed |
| `apps/api` (`test:pg`, node-postgres driver) | 80 passed |
| `apps/web` unit | 8 passed |
| Playwright (desktop, iPhone 13, Pixel 7, iPad Mini) | 11 passed |
| ESLint, `tsc` (all packages), web build, API build | clean / success |
| Docker image | not built locally (CI job added) |

---

## Session 1 — 2026-11-19

### Discovery
- There is **no code prototype**. The "prototype" is the Figma design, available as `high fi-1.png`, `low fi-1.png` and the user-flow diagrams in the PPTX. Everything was built from scratch, in the prototype's visual language.
- The paper's five modules are the product's spine: Consolidated Dashboard, Scenario Planner, Collaborative Ledger, Permissions & Roles, and Notifications plus the Activity Feed. Its evaluation tasks became acceptance tests: the 30% income drop with first-deficit month, delaying a payment two weeks, a shared budget with roles, @mention comments, and resolving a conflicting edit through history.
- Logo: the segmented "F·PULSE" wordmark exists only as ~242×84 px raster art in the Figma exports.

### Decisions (with reasons)
| Decision | Why |
|---|---|
| npm workspaces monorepo (`shared`, `api`, `web`) | One source of truth for validation, money math and permissions on both sides |
| Express 5 + Drizzle + PostgreSQL; **PGlite** for dev and test | Real Postgres semantics and migrations with zero local install; the same SQL runs in production on Postgres |
| Server sessions (random token, SHA-256 at rest, httpOnly SameSite=Lax cookie) + Argon2id | Established primitives, revocable sessions, no JWT pitfalls |
| CSRF: required `X-Requested-With` header + Origin check + SameSite | Simple and robust for a same-origin SPA |
| Integer cents and basis points; one rounding step (half away from zero) | Exact, auditable arithmetic |
| Day-by-day forecast simulation, aggregated to week or month | Catches intra-month dips (a bill before payday) that month-end views miss. The unit test confirms the first deficit is Apr 24, matching a hand trace |
| Rule-based "Smart Tips", each with a `basis` explanation, labelled rule-based rather than "AI" | Honest: the paper itself notes there is no ML |
| Private accounts invisible to everyone else, including owners and admins | The paper's "restricted personal discretionary funds"; household totals use shared accounts only |
| Logo vectorised by colour-layer tracing (quantise to 6 sampled colours → morphological clean-up → potrace) | Keeps the user's actual mark crisp; **not redrawn**. The app icon is the wordmark's own F·P lead glyph, cropped |
| Prototype donut replaced with a tall segmented bar + ranked bars | Data-viz guidance; same content ("We spent $X", group shares) |
| Chart palettes validated with the dataviz CVD validator | Groups: Living `#D9700D`, Entertainment `#8E3AA6`, Unexpected `#0A8FA8` (teal, because red is reserved for status). Series: income `#167A47`, spend `#D9700D`, projection `#3048FD` |
| Fonts self-hosted (Montserrat for brand headings, IBM Plex Sans for UI and figures) | Brand continuity with the prototype, no third-party font requests |
| Service worker precaches the app shell only, never API responses | Financial data is not cached on devices. The offline outbox stores only entries typed offline and is cleared on sign-out |

### Bugs found and fixed during the session (worth remembering)
- **Correlated subquery binding.** `gc.goal_id = ${goals.id}` rendered as `"id"` and bound to the inner table, so goal totals were 0. Fixed with literal `"goals"."id"` (also in accounts, households and transactions).
- **Budget false alarms.** Rent and daycare at 100% were flagged "close to limit". Added `billCovered`: categories paid by scheduled bills are on plan unless over budget (affects tips and alerts).
- **Tip crowding.** Five warnings of one kind hid everything else. Fixed with `rankTips`, which allows at most two per kind.
- **Rate limiter.** It was created inside the request handler, which v8 rejects. Limiters are now created at load with `skip`, and a test covers it.
- **Onboarding route race.** After creating a household, the router's `/register` redirect beat `navigate('/onboarding')`. Now we navigate before refreshing the session.
- **"Finish later" closed onboarding forever.** It now only returns to the dashboard; the "Finish setting up" banner remains.
- **Add-entry raced the account list.** Save is disabled while accounts load.
- Smaller fixes: a true minus sign on percentage sliders; consistent axis tick style; x-label collisions; a `/auth/session` probe so a fresh visit logs no console 401.

### Commits
1. `5a0101c` Baseline: research materials preserved
2. `4674c39` Backend API, schema, tests
3. `b57d88c` Web app, design system, all pages
4. (this commit) QA: Playwright E2E, component tests, rate-limit test, fixes, handoff docs

### Verification (end of session 1)
| Suite | Result |
|---|---|
| `packages/shared` (vitest) | 39 passed |
| `apps/api` (vitest, in-memory Postgres per file) | 79 passed: auth, CSRF, headers, isolation/ID manipulation, privilege escalation, private accounts, invitations, ledger, history/revert, conflicts, idempotency, transfers, attachments (magic bytes), CSV export injection, budgets and alerts dedupe, recurring, forecast, goals and rules, CSV import, seed and dashboard reconciliation, export and delete account, rate limiting |
| `apps/web` (vitest + Testing Library) | 8 passed |
| Playwright `desktop` | 5 passed: full journey (register → onboarding → entry → dashboard updates → refresh → sign out/in → planner 30% scenario), validation, invite + edit + @mention + notification + history, viewer restrictions, offline outbox sync |
| Playwright `iphone` / `android` / `tablet` | 6 passed: 10 pages each without horizontal overflow; add-entry sheet fits; touch-sized controls |
| ESLint (repo) | clean |
| `tsc --noEmit` (shared, api, web) | clean |
| `vite build` (web) | succeeds; PWA service worker generated; 531 kB main-chunk warning |
| API production build | **not yet done** (see step 1 above) |

### Security implemented (for SECURITY_AND_PRIVACY.md)
- Argon2id (OWASP parameters); timing-equalised login for unknown emails; one generic credential error.
- Session tokens are 256-bit random values stored only as hashes. Sessions slide hourly and can be listed and revoked. Changing or resetting a password revokes other sessions.
- Password reset tokens: single use, 30 minutes, hashed, and the same response whether or not the account exists.
- CSRF guard, Helmet CSP (`frame-ancestors 'none'`, self-only scripts), HSTS in production, `Cache-Control: no-store` on all API responses, `x-powered-by` off.
- Rate limits: login (per IP + email), register, password reset, uploads, and a global API limit.
- Zod validation on every input. Body size cap of 1.2 MB. Upload size cap with magic-byte type checks. Storage keys are random, never user filenames.
- Server-side membership resolution per request (404 for non-members); a capability matrix; category-scoped contributors; role-assignment rules that prevent escalation; owner-only destructive actions.
- Private-account isolation in queries, the activity feed, mentions and rule allocations.
- Logging covers method, path, status and timing only; bodies and queries are never logged; sensitive keys are redacted.
- CSV export neutralises formula injection. JSON data export and account deletion are available.
- **Not done:** Postgres row-level security, email verification, 2FA, encryption at rest beyond the database's own, and any compliance review (no GLBA/GDPR claims).
