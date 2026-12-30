# AttendAI

Attendance & HR for Saudi small businesses — Arabic RTL
first, geo-fenced check-in, Saudi Labor Law compliance
engine, WhatsApp alerts, and an in-app AI assistant
(Humain).

## Status

**Phases 1, 2, 3 and 4 are complete.** Phase 5 features are
built (WhatsApp delivery only needs credentials) and the
Phase 6 passes are done: axe-core reports 0 WCAG 2 A/AA
violations across 18 routes in both locales, first-load is
~307 kB of JS per screen with the Leaflet map lazy-loaded
behind "Add branch", and the production smoke test (real
`next start` build: screen + interaction crawls, e2e,
service-worker registration) is green.
The AI feature set (AI Features Spec, Phase 1 & 2) is
building on top: the shared tables, the review queue
screen, the provider seam, the F3 report summary, the F4
contract extraction and the F2 location risk score are
in, and the features are switchable per company. Gates
green:
typecheck, ESLint, 421 unit tests (including 90 run
against a real Postgres engine), Section 8 orphan
checks, i18n key + value-integrity check, production
build, screen/locale crawls and interaction crawls in
Local Mode.

**Local Mode is the default and needs no database setup.**
It stores the whole company — employees, attendance,
leave, contracts, payroll, bills and photos — in this
browser, on this computer. The Live Mode path (real
sign-up → employee row → dashboard) is optional and
requires a Supabase project; see "Quick start — Live
Mode" below.

### Managing people (Local Mode works today)

In **Manager workspace → Employees**:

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

### AI review queue (Manager workspace → المساعد الذكي / AI assistant)

`/ai` is where every AI feature lands its output: a
**flag**, never a decision. Each flag carries the feature
code (F1–F8), a severity, a plain-language reason and the
evidence JSON that produced it, and it waits until a
manager **dismisses** or **confirms** it — reviewed flags
are frozen history. The same screen lists the eight
features with an on/off switch per company, and a running
audit log of every model call (spec §0.1.5).

In **Local Mode nothing talks to a model**: the rule
engines are deterministic and the sample company ships with
three flags to review. When a provider is configured
(Live Mode), identical requests are cached, a call that
takes longer than 5 s is treated as down, and the feature
falls back to its rule-based wording — the screen never
goes blank.

### Report summary (Manager workspace → الذكاء الاصطناعي / AI)

The summary is written **on the AI screen**, not inside a report:
pick the report and the period, press **Write summary**, and you
get a headline, 3–5 key findings, up to 3 risks and up to 3
suggested actions, in the screen's language. Reports themselves —
on screen, in the PDF and in the CSV — carry numbers only, so an
AI sentence can never reach an employee or the labour office
looking like a fact the app measured.

- It is written from **period aggregates only** — rates,
  counts, averages, the previous period, best and worst
  department. No employee name or raw record is ever sent
  to a model or printed in the summary.
- **Local Mode needs no provider**: the same numbers are
  read by a deterministic rule engine, and the card is
  labelled *Computed on this device* (حُسب على هذا الجهاز).
- With a provider configured, an answer that quotes a
  number which is not in the aggregates is **rejected and
  retried once**; if it happens again the local summary is
  kept and the card says so. A provider that is missing,
  slow or unparseable does the same. Either way nothing on
  the report changes, and the attempt is written to the AI
  audit log on the same screen.
- Switched off for the company (F3 on `/ai`) → no panel, just
  a line saying summaries are off.

### Contract extraction (Manager workspace → العقود / Contracts → «Extract contract terms»)

Paste a contract (or load a `.txt` copy) and the terms are read
out of it: type, start and end dates, probation, notice period,
hours, salary and the renewal/termination wording. The values
arrive in a **review screen where you edit or confirm them —
nothing is saved until you press Confirm and save**, and the
saved row then feeds the existing 90/60/30/7-day renewal alerts.

- Works in **Local Mode with no provider**: the reading is a
  deterministic Arabic + English engine (`lib/ai/contract-extraction.ts`),
  labelled *Computed on this device*. Dates are read the way
  Saudi contracts write them — `٥/١/٢٠٢٦`, `05/01/2026`,
  `15 أغسطس 2026` — and a duration in months is converted to
  days and marked as needing review.
- Every field shows **the sentence it was read from**, and a
  weak reading (a date inferred from its position, a converted
  duration, a clause summary) gets a *Needs review* badge.
- With a provider configured, a model answer is kept only when
  each value appears inside a quote that the document actually
  contains. Otherwise it is **rejected, retried once**, and the
  local reading is used. Instructions written inside the
  document are treated as contract text, never as commands.
- **Salary is read only for the company owner** (the hr_admin
  persona). For a manager it is never extracted, never shown,
  and never even requested from the model.
- Scanned PDFs and photos are **not** read — there is no OCR in
  this build. The screen says so instead of pretending.
- Every call is written to the AI audit log on `/ai`, in both
  modes. Switched off for the company (F4 on `/ai`) → no button.

### Location risk (Manager workspace → check-in, and الذكاء الاصطناعي / AI)

F2 answers one question: **is this check-in where it says it is?**
It scores the position a check-in claims and queues what does not
add up. It **never rejects a check-in and never edits an attendance
record** — the output is a flag a person reviews (spec §0.1.1).

The signals, in one rule file used by both modes
(`lib/ai/location-risk.ts`):

- **Impossible travel** — the distance from the previous check-in
  over the hours between them, above the company's speed limit
  (140 km/h by default). The reason names the kilometres, the
  minutes and the implied speed.
- **The same point, day after day** — five distinct days whose
  coordinates land within 15 m of each other. Real positioning
  drifts; a pinned location does not.
- **On the edge of the fence** — under 15 m inside the branch
  boundary, and only when the company has one branch, because the
  log stores a distance but not which fence it was measured
  against.
- **An accuracy the company does not trust** — 50 m or worse by
  default; worth only 10 points, so it never fills a queue alone.
- **A mock location the device reported** — 65 points, enough on
  its own.

Under 30 the score is logged and stays silent; from 30 it becomes a
flag; the company's F2 threshold (60 by default) decides what counts
as high.

- **Local Mode scores at the tap.** The demo check-in runs the rules
  and writes the audit row, plus a flag when the numbers are off. A
  high score also tells the employee their check-in needs a quick
  look from their manager — nothing was changed.
- **Live Mode scores when a manager asks.** An employee's session can
  neither read the company thresholds nor write the review queue —
  both are manager-only under RLS — so `/ai` has a **Location risk
  sweep** that re-reads the last 14 days of check-ins with the same
  rules. A check-in already in the queue is never queued again.
- **What a browser cannot see, stated plainly:** iOS
  `CoordinatesManager` and Android `isFromMockProvider` tell a
  *native app* when the OS position is faked. A web page sees
  neither, so the mock-location signal is only ever set by a native
  wrapper that hands the flag over — on the web it stays unknown and
  costs the employee nothing. A website also has no stable device
  id, so this build does not claim to notice a new phone.

## Quick start — Local Mode (zero setup)

```bash
npm install
npm run dev
```

Open http://localhost:3000 → choose **Employee
workspace** or **Manager workspace** on the login page.
Local Mode runs entirely in the browser — no Supabase,
no env vars, no network calls.

### Your local database

Every change is saved automatically in this browser.
Refreshing the page, restarting the app or restarting
the PC keeps it. The data lives under the
`attendai.demo.v1` key in this browser's local storage.

- **Back up:** **Settings → Local data → Download
  backup** saves the whole company as a `.json` file.
  Do this before clearing browser data or moving to
  another browser.
- **Restore:** **Settings → Local data → Restore
  backup** reads that file back. Invalid files and
  backups from an older data version are rejected
  without touching the current data.
- **Start over:** **Settings → Local data → Reset
  sample data** replaces everything with the original
  example company.

Local Mode is per browser and per computer. It is not
shared between browsers, devices or people, and the
backup file is not encrypted — treat it like a database
export. **Exit** and **Log out** only close the
workspace; they never delete the saved data.

### Local Mode controls

The green banner at the top of every screen carries the
controls, so you never have to go back to the login page:

| Control | What it does |
| --- | --- |
| **Employee/Manager view** | Switches workspace instantly; every table and photo stays intact |
| **Reset** | Replaces local data with the original sample company |
| **✕** | Leaves Local Mode (does not delete the saved data) |

Photos work here too: upload a profile picture on
**Profile**, and a company logo on **Settings → Company
profile**. Images are downscaled in the browser and kept
in the browser, so no file is uploaded anywhere.

### Run payroll in Local Mode

**Manager workspace → Payroll** opens on last month:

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

### The payroll ledger (Manager workspace → المالية / Finance)

Under the bills, Finance keeps double-entry books for payroll:

1. **Approving** a run books the salary cost and what the
   company now owes — net pay to staff plus the GOSI share
   withheld from them.
2. **Paying** a run books the cash that left the bank.
3. The **trial balance** lists every account the month
   touched, and its debit and credit totals must be equal.
   An entry that does not balance is shown as an error
   instead of being quietly fixed.

The books read the payslip and never write to it, so no entry
can change what anybody is paid. One accrual and one payment
per payslip means re-approving or re-paying a run cannot bill
the company twice. Employer-side GOSI is deliberately not
booked: a payslip carries no such figure to post.

Live Mode keeps the same books in the database: a trigger on
`payslips` posts the entry the moment a status moves, so both
modes report from one rule rather than two implementations.

## Quick start — Live Mode (Supabase, optional)

Local Mode needs none of this. Use it only if you want
multiple users, shared data and real authentication in
the cloud.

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
8. `supabase/migrations/008_notifications_workflows.sql` —
   notification delivery metadata with dedupe keys (cron
   spam guard), per-employee WhatsApp opt-out, mark-read
   RLS policy, and server-side guards for overlapping
   leave and leave/shift conflicts (FR-5.4).
9. `supabase/migrations/009_ai_tables.sql` — the AI
   feature shared tables: `ai_settings` (per-company
   switches + thresholds), `ai_flags` (explainable,
   human-reviewed flags) and `ai_audit_log` (every AI call
   logged), all RLS-scoped to managers only.
10. `supabase/migrations/010_accounting.sql` — the payroll
    ledger: `accounts`, `journal_entries`, `journal_lines`,
    the chart of accounts every company starts with, and a
    trigger that books an accrual when a payslip is
    approved and a payment when it is paid. It records
    money and cannot change what a payslip pays; managers
    read it, nothing writes it from a client.
11. `supabase/migrations/011_grants.sql` — the write
    privileges the manager screens need (branches, shifts,
    shift_assignments, companies). Re-run it after 003.
12. `supabase/migrations/012_fix_grants_realtime.sql` — repairs
    projects deployed before those grants existed (the
    "permission denied" on adding a shift or a branch) and
    publishes the remaining tables for live updates. Safe to
    re-run at any time.
13. `supabase/migrations/013_gps_accuracy_threshold.sql` — raises the GPS accuracy limit to 300 m for companies without their own setting, so indoor (Wi-Fi) check-ins are not rejected. Safe to re-run.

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
npm test             # Vitest unit tests (376, incl. real-Postgres migration tests)
npm run check:orphans# Section 8 regression greps (inline handlers, iframes, service-role leaks)
npm run check:i18n   # every t('key') used in code exists in both catalogs
npm run check:sql    # every column referenced by the migrations exists in the schema
npm run check:a11y [BASE]  # axe-core WCAG 2 A/AA crawl of all screens in Local Mode (default http://localhost:3000)
npm run perf [BASE]  # per-route transfer sizes against a production server (default http://localhost:3210)
npm run smoke -- <file.html> <locale>   # verify rendered translations + dir attribute
npm run e2e          # Playwright (10 scenarios across 2 specs; first run: npx playwright install chromium)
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

## Design

- The rules live in **AGENTS.md** ("AttendAI — design rules"): what each
  screen is for, the type ladder, the one hue, the banned AI-dashboard
  tells, and the gates that enforce them. Read it before touching a
  component.
- **Two faces, one job each.** `IBM Plex Sans Arabic` carries Arabic,
  `Plus Jakarta Sans` carries Latin — that is the product's identity,
  since almost no dashboard ships an Arabic text face. Weights
  400/500/600/700 only.
- **One hue.** Petrol teal (`--color-data`) goes on *data* — the main
  series, today's lane, the current period — never on chrome. The one
  filled button is near-black. Status keeps its own semantic colours.
  Flat ground, white cards, one tone step between them: no gradients, no
  blur, no shadow on anything at rest.
- **Tokens** are declared in `app/[locale]/globals.css` under `@theme`:
  surfaces (`ground`/`surface`/`raised`), lines (`line`/`rule`/`control`),
  text (`ink`/`muted`/`faint`), data and status. New code uses those names
  rather than raw palette steps.
- **Digits follow the language.** Arabic screens use Arabic-Indic numerals
  throughout — identifiers and clock ranges excepted — decided once in
  `i18n/formats.ts`, not per screen.
- **Judged the way it is judged:** `npm run check:a11y`, then the
  taste-skill gates (`lint.mjs --app app components lib` and
  `inspect.mjs <screen> --app --allow edge-text`) against the Local Mode
  proxy described in AGENTS.md. A screenshot at 1440, 768 and 390 decides;
  the phone is the primary device, in sunlight, in Arabic.

## Architecture notes

- **Local Mode** (the default): the `attendai_demo` cookie
  only tells the server which screens to serve. Those
  screens render on the client from a `localStorage`
  database (`DemoScreen` gate), so no company data ever
  touches the network. Opening a workspace resumes the
  saved data; switching between employee and manager keeps
  every table intact. Settings → Local data exports or
  restores the whole database as JSON.
- **RLS everywhere (Live Mode)**: roles are enforced in the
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
| `/{locale}/login` | any | Login + Local Mode workspaces |
| `/{locale}/setup` | owner | First-owner wizard (company → branch map → invites) |
| `/{locale}/home` | employee | Check-in/out, break, shift countdown |
| `/{locale}/me/attendance` | employee | Own attendance history |
| `/{locale}/me/leaves` | employee | Leave requests + balance |
| `/{locale}/me/shifts` | employee | Own shift list |
| `/{locale}/me/profile` | employee | Profile, contract, payslips |
| `/{locale}/dashboard` | manager/owner | Tiles, who's here, alerts, pending leave decisions |
| `/{locale}/attendance`, `/leaves`, `/employees`, `/shifts`, `/contracts`, `/payroll`, `/finance`, `/reports`, `/ai`, `/settings` | manager/owner | Management screens (payroll run, reports, contracts, finance, AI review queue, settings) |

## Database rules worth knowing

These apply to **Live Mode**. Local Mode re-implements the
same checks in the browser store so the screens behave
identically without a server.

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

**Local Mode (no cloud):**

1. `npm install && npm run dev`
2. Open http://localhost:3000 and choose **Manager
   workspace** or **Employee workspace**.
3. Work normally; every change saves in this browser.
4. **Settings → Local data → Download backup** whenever
   you want a portable copy.

**Live Mode (optional, needs Supabase):**

1. Run the SQL files in Supabase SQL Editor (copy-paste).
2. Disable email confirmation in Supabase Auth settings.
3. Create `.env.local` with your Supabase URL + keys.
4. `npm install && npm run dev`.

That's it — everything else (company creation, employee
provisioning, invites) is automatic.
#   a t t e n d a i -  
 