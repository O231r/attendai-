# AttendAI

Attendance & HR for Saudi small businesses — Arabic RTL
first, geo-fenced check-in, Saudi Labor Law compliance
engine, WhatsApp alerts, and an in-app AI assistant
(Humain).

## Status

**Phases 1, 2 and 4 are complete.** Gates green:
typecheck, ESLint, 263 unit tests (including 79 run
against a real Postgres engine), Section 8 orphan
checks, i18n key check, production build (48 routes),
36 screen/locale crawls and 48 interaction crawls in
Demo Mode.

The Live Mode path (real sign-up → employee row →
dashboard) needs the Supabase project first — see
"Quick start — Live Mode" below.

### Managing people (Demo Mode works today)

In **Manager Demo → Employees**:

- **Add employee** — name, Arabic name, email, phone,
  department, position.
- **Access & status** — promote someone to *Manager* so
  they can run attendance, leave, payroll and finance,
  or set them to *Inactive* / *Terminated*.
- **Any row's ⋯ button** opens their full profile, where
  you can also **set or replace their photo** — most
  staff never open their own Profile tab.

Only the *owner* can grant the *owner* role. A manager
cannot promote anyone (including themselves) to owner,
cannot edit the owner's privileged fields, and cannot
raise their own leave balance. These are enforced by a
database trigger, not just the UI — see
`supabase/migrations/002_functions.sql`.

## Quick start — Demo Mode (zero setup)

```bash
npm install
npm run dev
```

Open http://localhost:3000 → click **Employee Demo**
or **Manager Demo** on the login page. Demo Mode runs
entirely on local seed data in your browser — no
Supabase, no env vars, no network calls. Use it to
explore every screen.

### Demo Mode controls

The amber banner at the top of every screen carries the
controls, so you never have to go back to the login page:

| Control | What it does |
| --- | --- |
| **Employee/Manager view** | Switches role instantly, keeping the data you already created |
| **Reset** | Restores the original seed — use it after clicking through the data into a mess |
| **✕** | Leaves Demo Mode |

Photos work here too: upload a profile picture on
**Profile**, and a company logo on **Settings → Company
profile**. Images are downscaled in the browser and kept in
the browser, so no file is uploaded anywhere.

### Run payroll in the demo

**Manager Demo → Payroll** opens on last month:

1. Review the amounts — each one is computed live from
   that month's attendance, leave and overtime. Nothing is
   saved yet. Use the search, status and sort controls above
   the table to focus on one employee or one status: the
   totals and CSV follow the filter, while Generate /
   Approve all / Pay all still cover the whole run.
2. **Generate draft** stores the run.
3. **Approve drafts**, then **Mark approved as paid**.
4. Press **Payslip** on any row for the bilingual
   Arabic + English payslip, then **Print / Save PDF**.
   The browser's print dialog produces a real PDF.
   Employees get the same document from **Profile →
   Payslip PDF**.
5. **Export to Excel** downloads a UTF-8 CSV that Excel
   opens with Arabic intact.

Press **Generate draft** again after changing something:
drafts update, but approved and paid amounts never move.
That is enforced by `007_payroll.sql`, not just the UI.

**Reports** has seven tables (daily and monthly
attendance, lateness, leave, overtime, contract expiry,
payroll). Pick an employee from the filter and click any
column header to sort; the table, the printed PDF and the
CSV export all follow the same filtered order.

## Quick start — Live Mode (Supabase)

### 1. Create a Supabase project

https://supabase.com/dashboard → New project. Then
copy **Project URL** and **anon public** key from
Settings → API.

### 2. Apply the database migrations

In Supabase SQL Editor, run these files **in order**
(copy-paste each file's full contents). All seven are
safe to re-run:

1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_functions.sql`
3. `supabase/migrations/003_rls.sql`
4. `supabase/migrations/004_storage.sql` — creates the
   `avatars` and `company-logos` buckets for profile
   pictures and the company logo.
5. `supabase/migrations/005_biometrics.sql` — the WebAuthn
   credential and challenge tables for biometric check-in
   (FR-2.3).
6. `supabase/migrations/006_realtime.sql` — puts the
   attendance tables in the `supabase_realtime`
   publication so the dashboard updates itself (FR-6.1).
   Without it the socket connects, the UI says
   "live", and nothing ever arrives.
7. `supabase/migrations/007_payroll.sql` — the payroll
   state machine (`draft → approved → paid`). Approved
   and paid amounts can never be rewritten by a
   re-run (FR-9.1).

(Optional reference data: `supabase/seed.sql`.)

> If you already ran an older copy of `001_schema.sql`,
> re-run it — it now ends with three idempotent
> `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements
> that add `created_at` to `branches` and `shifts`, and
> `logo_url` to `companies`.

You can verify all of this locally before pasting:
`npm test` runs the migrations against a real Postgres
engine (PGlite) and asserts the business rules
(geofencing, one check-in per day, one break per day,
atomic leave approval, tenant isolation).

### 3. Configure Auth settings

In Supabase Dashboard → Authentication → Providers →
**Email**: disable **"Confirm email"** (Enable email
confirmation = OFF). This lets first sign-up land
directly in the setup wizard.

### 4. Set environment variables

Copy `.env.example` to `.env.local` and fill in:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR-ANON-KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR-SERVICE-ROLE-KEY
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

(`ANTHROPIC_API_KEY`, `WHATSAPP_TOKEN`,
`WHATSAPP_PHONE_ID`, `CRON_SECRET` are optional —
the app runs without them; WhatsApp logs
"disabled" until configured.)

### 5. Run

```bash
npm run dev
```

Sign up → your company is created automatically by a
database trigger → the 3-step setup wizard runs
(company → first branch on the map → invite
employees).

## Commands

```bash
npm run dev          # dev server (http://localhost:3000)
npm run build        # production build
npm run start        # production server
npm run verify       # all quality gates: typecheck + lint + tests + orphan + i18n + sql + build
npm run typecheck    # tsc --noEmit
npm run lint         # ESLint
npm test             # Vitest unit tests (263, incl. real-Postgres migration tests)
npm run check:orphans# Section 8 regression greps (inline handlers, iframes, service-role leaks)
npm run check:i18n   # every t('key') used in code exists in both catalogs
npm run check:sql    # every column referenced by the migrations exists in the schema
npm run smoke -- <file.html> <locale>   # verify rendered translations + dir attribute
npm run e2e          # Playwright (6 specs; first run: npx playwright install chromium)
```

## Deploy to Vercel

```bash
# 1. Push to GitHub/GitLab, then import the repo at vercel.com
# 2. Add the env vars from .env.example (Project Settings → Environment Variables)
# 3. Deploy. First visit: /ar (Arabic) or /en (English)
```

No build secrets are needed — migrations are applied
manually in Supabase (step 2 above), which is the
recommended flow for Supabase + Vercel.

## Architecture notes

- **Demo Mode** (Section 6): the `attendai_demo` cookie
  routes demo screens, which then render on the client
  from a `localStorage` store (`DemoScreen` gate). Demo
  data never touches the network and is cleared on real
  login.
- **RLS everywhere**: roles are enforced in the
  database (`current_company_id()`, `is_manager()`),
  not just in the UI. Check-in/breaks/leave
  decisions run through security-definer RPCs
  (`check_in`, `check_out`, `start_break`,
  `end_break`, `decide_leave`).
- **Server-side business rules**: geofence (Haversine),
  GPS accuracy threshold, one-check-in-per-day,
  break limits, and atomic leave-balance deduction
  all live in `supabase/migrations/002_functions.sql`.
- **Biometric caveat (FR-2.3):** a web app cannot read
  raw fingerprints or face data. WebAuthn confirms
  that the **device owner** passed their phone's
  biometric (Face ID / fingerprint). That is the
  intended design — see ATTENDAI_SPEC.md Section 5.2.
- **Payroll is a review before a write.** Every amount is
  computed live from the month's attendance and leave;
  nothing is stored until you press *Generate draft*.
  Approved and paid payslips can never be rewritten by a
  re-run (`007_payroll.sql`).
- **Payslip PDF is bilingual** (Arabic + English) and is
  produced through the browser's print dialog — *Print /
  Save PDF* on any payslip. Arabic shaping is handled by
  the browser, which is what makes the output correct.
- **Excel export is UTF-8 CSV** with a BOM, so Excel reads
  Arabic correctly. Export is on both Payroll and Reports,
  and exports the rows currently shown by the filters.
- **List filters are client-side.** Employees, attendance,
  leave, contracts, finance, payroll and reports filter and
  sort the already-loaded rows, so narrowing a list needs no
  server round trip. Payroll approvals still apply to the
  whole run, never just the visible rows.
- **Labor-law disclaimer:** defaults reflect the Saudi
  Labor Law as commonly applied; verify against
  current regulations (Section 7).

## Project structure

```
app/[locale]/        (auth) login/signup/reset · (employee) home, me/* · (manager) dashboard, …
app/api/             health, invite, attendance/check-in|check-out, breaks/start|end
components/          ui (shadcn-style), layout (shells), home, dashboard, …
i18n/                routing.ts (defineRouting) + request.ts (getRequestConfig)
lib/                 auth, data (live + demo), demo (store + seed), supabase (clients + types)
supabase/migrations/ 001 schema … 007 payroll (001–003 core, 004 media, 005 biometrics, 006 realtime, 007 payroll)
messages/            en.json, ar.json
tests/               Vitest unit tests
e2e/                 Playwright specs
scripts/             check-orphans.mjs (Section 8 greps), smoke-check.mjs
```

## Routes

| URL | Who | Screen |
| --- | --- | --- |
| `/ar`, `/en` | any | Redirects by role (employee → `/home`, manager → `/dashboard`) |
| `/{locale}/login` | any | Login + Demo Mode buttons |
| `/{locale}/setup` | owner | First-owner wizard (company → branch map → invites) |
| `/{locale}/home` | employee | Check-in/out, break, shift countdown |
| `/{locale}/me/attendance` | employee | Own attendance history |
| `/{locale}/me/leaves` | employee | Leave requests + balance |
| `/{locale}/me/shifts` | employee | Own shift list |
| `/{locale}/me/profile` | employee | Profile, contract, payslips |
| `/{locale}/dashboard` | manager/owner | Tiles, who's here, alerts, pending leave decisions |
| `/{locale}/attendance`, `/leaves`, `/employees`, `/shifts`, `/contracts`, `/payroll`, `/finance`, `/reports`, `/settings` | manager/owner | Management screens (payroll run, reports, contracts, finance, settings) |

## Database rules worth knowing

- **All business logic is in the database.** Geofence
  distance (Haversine), GPS accuracy threshold, one
  check-in per day, one break per day, break-time
  deduction from worked minutes, and atomic leave-
  balance deduction all run inside security-definer
  RPCs. The browser cannot talk to the tables directly.
- **Client-supplied values are never trusted.** Invite
  signup forces `role='employee'` (metadata is
  attacker-controlled), `guard_employee_update()`
  blocks employees from editing their own
  role/company/salary/balance, and
  `guard_leave_insert()` forces every new leave to
  `pending` so nobody can self-approve one.
- **The migrations are tested.** `tests/sql-migrations.
  test.ts` runs all three files against a real
  PostgreSQL engine and asserts 42 behaviours,
  including that an employee cannot read another
  tenant's rows.

## Manual steps summary (for Omar)

1. Run the 3 SQL files in Supabase SQL Editor (copy-paste).
2. Disable email confirmation in Supabase Auth settings.
3. Create `.env.local` with your Supabase URL + keys.
4. `npm install && npm run dev`.

That's it — everything else (company creation, employee
provisioning, invites) is automatic.
