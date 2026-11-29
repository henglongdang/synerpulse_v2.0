# API Reference

Base path `/api`. JSON in and out. All money values are **integer cents**. Percentages are **basis points** (1 bp = 0.01%). Dates are `YYYY-MM-DD` and timestamps are ISO-8601. Request schemas live in `packages/shared/src/schemas.ts` and response types in `packages/shared/src/types.ts`; this page lists the routes and the rules that apply to them.

## Conventions

| Topic | Rule |
|---|---|
| Authentication | Session cookie (`fp_session`, or `__Host-fp_session` when secure). It is set by register and login, httpOnly, SameSite=Lax, and the expiry slides forward hourly (30 days by default). |
| CSRF | Every non-GET request must send `X-Requested-With: synerpulse`. If an `Origin` header is present it must match `APP_ORIGIN` or the request host. Otherwise the response is `403 csrf`. |
| Errors | `{ "error": { "code", "message", "details?": { field: [messages] }, "current?" } }`. Codes include `bad_request` (400), `invalid_credentials`/`unauthorized` (401), `forbidden`/`csrf`/`demo_locked` (403), `not_found` (404), `conflict` (409), `invitation_unavailable` (410), `payload_too_large` (413), `rate_limited` (429), `internal` (500, never with internals). |
| Household isolation | Household routes are `/api/households/:householdId/...`. Non-members get **404** for the household and everything in it, and foreign ids anywhere also return 404. |
| Capabilities | Role checks use the matrix in `packages/shared/src/permissions.ts`. Below, **cap** = the required capability: viewer < contributor < admin < owner. "Private" means the caller must own the private account involved. |
| Concurrency | Transaction edits require `expectedVersion`. A mismatch returns 409 with `current` (the server copy). |
| Idempotency | Creating a transaction or transfer accepts `clientRequestId` (UUID). A retry returns the original with **200** instead of 201. |
| Caching | All API responses send `Cache-Control: no-store`. |
| Rate limits | Login: 10 **failed** attempts per 15 min per IP and email (successful sign-ins don't count, and the public demo account is exempt in demo mode). Register 10/h, password reset 5/h, uploads 60/h, browser error reports 20/min, everything 300/min. Limits key on the client IP, so `TRUST_PROXY` must match the proxies in front of the app (`cloudflare` on Render). |
| Size limits | JSON bodies ≤ 1.2 MB; uploads ≤ `MAX_UPLOAD_MB` (5 MB). |

## Auth & profile: `/api/auth`, `/api/me`

| Method & path | Auth | Purpose |
|---|---|---|
| POST `/auth/register` `{name,email,password}` | – | Create an account and sign in (201). 409 if the email exists. |
| POST `/auth/login` `{email,password}` | – | Sign in. One generic 401 for any bad credentials. |
| POST `/auth/logout` | – | End this session (204). |
| GET `/auth/session` | – | `{ me: MeDTO \| null }`. The web app's session probe. |
| GET `/auth/me` | ✔ | `MeDTO`: user, households (most recent first), notification prefs, unread count. 401 when signed out. |
| PATCH `/auth/me` `{name}` | ✔ | Update profile. |
| PUT `/auth/me/notification-prefs` | ✔ | Replace alert preferences (threshold %, reminder days, toggles, safety buffer). |
| POST `/auth/me/last-household` `{householdId}` | ✔ | Remember the selected household. |
| POST `/auth/password/change` `{currentPassword,newPassword}` | ✔ | Change password; other sessions are revoked. |
| POST `/auth/password/forgot` `{email}` | – | Email a single-use reset link (30 min). Same response whether or not the account exists. |
| POST `/auth/password/reset` `{token,password}` | – | Set a new password; all sessions are revoked. |
| GET `/auth/sessions` · DELETE `/auth/sessions/:id` | ✔ | List and revoke your own sessions. |
| GET `/me/export` | ✔ | JSON download of all data you can see. |
| DELETE `/me` `{password}` | ✔ | Delete the account. 409 if you own a household that has other members. |
| GET `/notifications?unread&limit` | ✔ | Your inbox plus unread count. |
| POST `/notifications/:id/read` · POST `/notifications/read-all` · DELETE `/notifications/:id` | ✔ | Manage the inbox. |
| GET `/integrations` | ✔ | Data-source status (manual, CSV, aggregator not configured). |
| GET `/health` | – | `{ ok: true, database, proxy }`. `database` is `"postgres"` or `"embedded"`; the uptime check fails if production isn't on PostgreSQL. `proxy` is `{ trust, hops, resolvesVisitor }`, with no addresses: the `TRUST_PROXY` mode, the number of hops the request passed through, and whether the resolved client IP is a real visitor rather than a proxy. |
| GET `/demo` | – | `{ enabled:false }`, or with `DEMO_MODE` on: `{ enabled, password, resetHours, accounts:[{role,name,email,summary}] }`, one sign-in per sample role (owner, admin, contributor, viewer). `email` (the owner) is kept for older clients. |
| GET `/meta` | – | `{ emailDelivery }`: whether password-reset emails can reach people (always true outside production; in production only with `EMAIL_TRANSPORT=smtp`). The reset page explains the situation when it's false. |
| POST `/client-errors` `{kind,message,stack?,path}` | – | Browser error report (204), written to the server log. `kind` is `error`, `unhandledrejection` or `render`; message ≤ 500 chars, stack ≤ 4000, path ≤ 200 (query strings and ids are stripped). 20/min. |

## Households, members, invitations

| Method & path | cap | Purpose |
|---|---|---|
| POST `/households` `{name,currency,timezone?}` | signed in | Create a household (caller becomes owner; default categories are created). |
| GET `/invitations/:token` | – | Preview an invitation: household, inviter, role, status. |
| POST `/invitations/:token/accept` | signed in | Join. Email-locked invites require the matching email; used, expired or revoked invites return 410. |
| GET `/households/:hid` | member | Household (your role and category scope) plus members. |
| PATCH `/households/:hid` `{name?,currency?,timezone?}` | household.update | Rename, change the currency label, or change the time zone (IANA; it sets the household's "today"). |
| DELETE `/households/:hid` `{confirmName}` | household.delete (owner) | Delete everything. |
| POST `/households/:hid/onboarded` | household.update | Mark setup complete. |
| GET `/households/:hid/members` | member | List members with roles and scopes. |
| PATCH `/households/:hid/members/:userId` `{role?,categoryScope?}` | members.manage | Only roles strictly below your own; never your own role; never the owner. |
| DELETE `/households/:hid/members/:userId` | members.manage, or self | Remove a member, or leave. The owner cannot leave. The person's private accounts are deleted; their shared accounts pass to the owner. |
| POST `/households/:hid/transfer-ownership` `{userId}` | owner | The old owner becomes admin. |
| GET / POST `/households/:hid/invitations` · DELETE `.../:inviteId` | members.manage | Create (returns `url` once; 7-day expiry, optional `email` lock, `categoryScope` for contributors), list or revoke. |

## Accounts & categories (prefix `/households/:hid`)

| Method & path | cap | Purpose |
|---|---|---|
| GET `/accounts?scope&includeArchived` | member | Visible accounts with computed `balanceCents`. Scope `household` = shared, `personal` = your private ones. |
| POST `/accounts` | accounts.manage (shared) / any non-viewer (private) | Debts are entered with a negative opening balance. |
| PATCH `/accounts/:id` | manage, or owner of a private account | Rename, institution, last4, credit limit, `archived`. |
| POST `/accounts/:id/balance` `{balanceCents,date,note?}` | same | Records the difference as an `adjustment` ledger entry. |
| DELETE `/accounts/:id` `{confirm:true}` | same | Permanent; prefer archiving. |
| GET `/categories` · POST · PATCH `/:id` | categories.manage for writes | Groups are `living`, `entertainment`, `unexpected`, `income`. Names are unique per household (409); categories are archived, not deleted. |

## Ledger (prefix `/households/:hid/transactions`)

| Method & path | cap | Purpose |
|---|---|---|
| GET `/?page&pageSize≤100&q&accountId&categoryId(\|uncategorized)&type&from&to&tag&memberId&scope&sort(date\|amount\|created)&dir` | member | `Paginated<TransactionDTO>` with `canEdit` per row. |
| GET `/export.csv?…same filters` | member | CSV export with spreadsheet-formula neutralisation. |
| GET `/:id` | member | One entry. |
| POST `/` `{accountId,type(expense\|income),amountCents>0,date,description,merchant?,categoryId?,notes?,tags[],clientRequestId?}` | transactions.create | Validates the account, its opening date, and that the category matches the type. Contributor scope is enforced. Automation rules run. Returns `appliedRules`. |
| POST `/transfers` `{fromAccountId,toAccountId,amountCents,date,description,clientRequestId?}` | transactions.create | Two linked legs, excluded from income and spending totals. |
| PATCH `/:id` `{expectedVersion,…fields}` | can edit the entry | Optimistic concurrency. Transfers and adjustments allow only description, notes and tags. |
| DELETE `/:id` · POST `/:id/restore` | can edit | Soft delete and restore (both legs of a transfer). |
| GET `/:id/history` | member | Revisions newest first, with field-level changes. |
| POST `/:id/revert` `{version,expectedVersion}` | can edit | Restore a past version (recorded as a new revision). |
| GET / POST `/:id/comments` `{body,mentions[]}` · DELETE `/:id/comments/:cid` | comments.create; author or admin to delete | Mentions are filtered to members; notifications follow each user's preferences. Entries on private accounts cannot mention anyone. |
| GET / POST `/:id/attachments` (multipart `file`) · GET / DELETE `/:id/attachments/:aid` | can edit for writes | JPEG, PNG, WebP or PDF, verified by magic bytes; at most 10 per entry; downloads are `private, no-store`. |

Every `TransactionDTO` also carries `isSplit` (shared between members, see below).

## Split & settle (prefix `/households/:hid`, session 6)

| Method & path | cap | Purpose |
|---|---|---|
| GET `/transactions/:id/split` | member who can see the entry | `{ split: SplitDTO \| null }`: the payer and every share. |
| PUT `/transactions/:id/split` `{paidBy, shares:[{userId, amountCents>0}] (2–20, distinct)}` | can edit the entry | Create or replace. Expenses on **shared** accounts only. Shares must add up to the expense exactly (400 with `details.shares` otherwise); every person must be a member (404). Other participants get a notification. |
| DELETE `/transactions/:id/split` | can edit the entry | Remove the split (204). |
| GET `/balances` | member | `BalancesDTO`: each member's net (positive = is owed), the fewest settle-up payments, recent split expenses, recent settlements. Deleted entries and private accounts never count. |
| POST `/settlements` `{fromUserId,toUserId,amountCents,date,note?}` | transactions.create | Record a payment between two different members (201, returns the new balances). Both get a notification. |
| DELETE `/settlements/:id` | whoever recorded it, or an owner/admin | Remove a payment (204). |

Changing an expense's amount or type removes its split (the history records `split → removed`), since the old shares no longer add up.

## Planning (prefix `/households/:hid`)

| Method & path | cap | Purpose |
|---|---|---|
| GET `/budgets/:month` | member | `BudgetMonthDTO`: groups, then lines with spent, remaining, `usedBp`, `status` and `billCovered`. |
| GET `/budgets/overview?months≤24` | member | Monthly income against spending. |
| GET `/budget-week?date` | member | `WeekBudgetDTO` for the Monday–Sunday week containing `date` (default: the household's today). Each day carries its month's budget ÷ days in that month; categories paid by a scheduled bill are left out and counted in `excludedBillCategories`. |
| GET `/calendar?month&scope` | member | `SpendingCalendarDTO`: every day's spending, income and entry count; bills and income already paid and still scheduled that month; `typicalDailySpendCents` (average of the three months before). |
| PUT `/budgets` `{month,expectedIncomeCents,items[]}` | budgets.manage | Plan applies from `month` onward. Spending categories only. |
| DELETE `/budgets/:month` | budgets.manage | Remove that month's plan; the previous one applies again. |
| GET / POST `/goals` · PATCH `/goals/:id` | goals.manage for writes | Returns `progressBp`, `requiredMonthlyCents`, `projectedCompletion` and `onTrack`. |
| GET / POST `/goals/:id/contributions` · DELETE `.../:cid` | goals.contribute / goals.manage | A withdrawal cannot exceed the amount saved. |
| GET / POST `/recurring` · PATCH / DELETE `/recurring/:id` | recurring.manage (shared) / owner (private) | Bills and income; `minAmountCents` sets the floor for variable income. |
| POST `/recurring/:id/pay` `{date?,amountCents?,accountId?}` · POST `/recurring/:id/skip` | recurring.markPaid | Posts a linked ledger entry and advances the schedule (skip only advances). |
| POST `/forecast` `{horizonMonths(3\|6\|12\|24),granularity(week\|month),scope,incomeMode(expected\|conservative),adjustments[]}` | member | `ForecastResultDTO`: baseline, optional scenario, `lowIncome` (the shown projection again with irregular income at its minimum; null in conservative mode or when no stream has a lower minimum), assumptions and upcoming events. Adjustment kinds: `income_change`, `expense_change`, `one_time`, `delay_bill`, `new_recurring`. |
| GET / POST `/scenarios` · PUT / DELETE `/scenarios/:id` | scenarios.manage for writes | Saved what-ifs, shared with the household. |
| GET `/dashboard?scope&range(1M\|6M\|1Y\|ALL)` | member | `DashboardDTO`. Also triggers a throttled alert sweep. |
| GET `/insights` | member | Smart tips, with at most two per kind. |
| GET `/spending?month&scope` | member | Spending by category for a month. |
| GET / POST `/rules` · PATCH / DELETE `/rules/:id` | rules.manage for writes | Conditions: type, description/merchant contains, tag, category, account, amount range. Actions: set category, add tags, allocate a percentage to a goal. |
| GET `/activity?before&limit&entityType&entityId` | activity.view | Audit feed (cursor pagination). Private-account events are visible only to their owner. |
| POST `/imports/preview` · POST `/imports/commit` | imports.run | `{accountId,csv,mapping,dateFormat,invertAmounts,skipDuplicates}`. Preview flags errors and duplicates; commit imports the valid rows. |
