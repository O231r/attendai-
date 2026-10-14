# AttendAI — Spec-Driven Build Document

> **Audience:** OpenCode (AI coding agent). **Owner:** Omar (non-manual-coder; make implementation decisions yourself, explain briefly, keep going).
> **Goal:** Rebuild AttendAI as a production-quality, installable web app (PWA) with a manager dashboard and an employee mobile experience, for Saudi small-to-medium businesses (5–20 employees).

---

## 0. How OpenCode must work with this document

1. Treat this file as the **source of truth**. If code and spec disagree, fix the code or propose a spec change in `docs/DECISIONS.md`.
2. Work **phase by phase** (Section 10). Do not start a phase until the previous phase's acceptance criteria pass.
3. After each task: run lint, typecheck, tests, and the app. Never report "done" without running it.
4. Never ask Omar to write code. If something needs a manual step (e.g. running SQL in Supabase, adding an env var), give **exact copy-paste instructions**.
5. Commit after every task with a clear message. Keep `README.md` current with setup + run + deploy steps.
6. Before finishing any phase, grep for orphaned handlers/undefined functions and dead code (see Section 8).

---

## 1. Product summary

**AttendAI** is a Saudi-focused HR and attendance SaaS.

**Differentiators (must be visible in the product):**
- Full **Arabic RTL** + English LTR, switchable at runtime.
- **Saudi Labor Law compliance engine** (config-driven, see Section 7).
- **Humain**: in-app AI assistant (Claude API, called server-side only).
- **WhatsApp alerts** for key events.
- **Geo-fenced + biometric check-in** that only works when the employee is physically at the workplace.

**Users / roles:** `owner`, `manager`, `employee` (role-based access, enforced at the database with RLS, not only in the UI).

---

## 2. Tech stack (decided — do not substitute without a DECISIONS.md entry)

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js (App Router) + TypeScript** | Real routing, server routes to hide secrets, easy Vercel/Netlify deploy |
| UI | **Tailwind CSS + shadcn/ui** | Fast, consistent, RTL-friendly (use logical properties: `ms-`, `me-`, `ps-`, `pe-`, `start`, `end`) |
| i18n | **next-intl** (ar default, en) | RTL/LTR switch, `dir` attribute on `<html>` |
| Backend/DB/Auth | **Supabase** (Postgres, Auth, RLS, Storage, Realtime) | Already in use |
| Mobile | **PWA** (manifest + service worker, installable) | Mobile-first, no app store |
| Biometrics | **WebAuthn platform authenticator** (Face ID / fingerprint via device) | See caveat in 5.2 |
| Charts | Recharts | Dashboard |
| PDF | Server-side PDF (e.g. `@react-pdf/renderer`) with Arabic font embedded (Noto Naskh/IBM Plex Sans Arabic) | Arabic shaping must render correctly |
| Excel export | SheetJS (`xlsx`) | Already used |
| Dates | `date-fns` + Hijri display via `Intl` (`ar-SA-u-ca-islamic-umalqura`) | Saudi calendar |
| Font | Plus Jakarta Sans (Latin) + IBM Plex Sans Arabic (Arabic) | Keep existing brand look |
| Tests | Vitest (unit), Playwright (e2e) | |
| Hosting | Vercel (preferred) or Netlify | |

**Visual style:** light theme, glassmorphism cards, gradient primary buttons, rounded corners, generous spacing. Mobile-first for the employee side; dense-but-clean dashboard for managers.

---

## 3. Architecture

```
/app
  /(auth)/login, /signup, /reset
  /(employee)/home, /attendance, /leaves, /shifts, /profile
  /(manager)/dashboard, /employees, /attendance, /leaves, /shifts,
            /contracts, /payroll, /finance, /reports, /settings
  /api/humain            (Claude proxy)
  /api/whatsapp          (send + webhook)
  /api/reports/[type]    (PDF/Excel)
  /api/cron/*            (renewal alerts, absence marking, shift reminders)
/components  /lib  /i18n  /supabase (migrations, seed.sql)  /tests  /docs
```

**Rules**
- **Finance is a normal route (`/finance`), not an iframe.** (The old iframe workaround existed only because of single-file HTML collisions. A proper component structure removes that problem.)
- All secrets (Claude API key, WhatsApp token, Supabase service role) live in **server-only env vars**. Never in client code.
- All business rules (geofence distance, break limit, leave balance, labor-law calculations) are validated **server-side / in the database**, never trusted from the client.
- Every table has `company_id` from day one (multi-tenant ready) and RLS scoped by it.

**Env vars** (`.env.example` must list all):
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`.

---

## 4. Data model (Supabase / Postgres)

Run as migrations in `/supabase/migrations`. UUID primary keys everywhere. **Columns that clients may omit must be nullable or have defaults** (see Section 8, bug #1).

```sql
-- companies
create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_ar text,
  cr_number text,
  timezone text not null default 'Asia/Riyadh',
  weekend_days int[] not null default '{5,6}',      -- Fri, Sat
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- employees (1:1 with auth.users via id)
create table employees (
  id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid references companies(id),
  full_name text,
  full_name_ar text,
  email text,
  phone text,
  role text not null default 'employee' check (role in ('owner','manager','employee')),
  department text,
  position text,
  nationality text default 'Saudi',            -- NULLABLE with default (never NOT NULL w/o default)
  national_id_iqama text,
  hire_date date,
  status text not null default 'active' check (status in ('active','inactive','terminated')),
  leave_balance numeric default 21,
  base_salary numeric(12,2),
  housing_allowance numeric(12,2) default 0,
  transport_allowance numeric(12,2) default 0,
  other_allowance numeric(12,2) default 0,
  manager_id uuid references employees(id),
  avatar_url text,
  created_at timestamptz not null default now()
);

create table branches (                         -- geofence locations
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  name text not null,
  lat double precision not null,
  lng double precision not null,
  radius_m int not null default 100,
  qr_secret text not null default encode(gen_random_bytes(16),'hex')
);

create table shifts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  name text not null,
  start_time time not null,
  end_time time not null,
  grace_minutes int not null default 10,
  crosses_midnight boolean not null default false
);

create table shift_assignments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  shift_id uuid not null references shifts(id),
  branch_id uuid references branches(id),
  work_date date not null,
  unique (employee_id, work_date)
);

create table attendance_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  check_in_at timestamptz,
  check_out_at timestamptz,
  method text check (method in ('gps','qr','biometric','manual')),
  lat double precision, lng double precision, accuracy_m numeric,
  distance_m numeric,
  status text default 'present' check (status in ('present','late','absent','leave','holiday')),
  late_minutes int default 0,
  worked_minutes int default 0,
  notes text,
  unique (employee_id, work_date)
);

create table breaks (                           -- ONE break per day, max 60 minutes
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  unique (employee_id, work_date)
);

create table leave_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  type text not null check (type in ('annual','sick','unpaid','marriage','bereavement','maternity','hajj','exam','other')),
  start_date date not null,
  end_date date not null,
  days numeric not null,
  reason text,
  attachment_url text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decided_by uuid references employees(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now()
);

create table contracts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  type text not null check (type in ('fixed','indefinite')),
  start_date date not null,
  end_date date,
  probation_days int default 90,
  document_url text,
  status text not null default 'active' check (status in ('active','expiring','expired','terminated')),
  renewal_notified_at timestamptz
);

create table payslips (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  period_month date not null,                   -- first day of month
  base numeric(12,2), allowances numeric(12,2),
  overtime numeric(12,2) default 0,
  deductions numeric(12,2) default 0,
  gosi_employee numeric(12,2) default 0,
  net numeric(12,2),
  status text default 'draft' check (status in ('draft','approved','paid')),
  paid_at timestamptz,
  unique (employee_id, period_month)
);

create table finance_bills (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  title text not null,
  category text,
  amount numeric(12,2) not null,
  due_date date,
  status text default 'unpaid' check (status in ('unpaid','paid','overdue')),
  paid_at timestamptz
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid references employees(id) on delete cascade,
  channel text check (channel in ('in_app','whatsapp','email')),
  title text, body text,
  read_at timestamptz, sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table audit_log (
  id bigserial primary key,
  company_id uuid, actor_id uuid, action text, entity text, entity_id uuid,
  meta jsonb, created_at timestamptz not null default now()
);
```

### 4.1 Required database logic
- **`handle_new_user()` trigger on `auth.users`** → auto-creates the `employees` row (and the company for the first owner signup). Must wrap in `EXCEPTION WHEN OTHERS` so signup never fails because of the trigger (log to `audit_log` instead).
- **Helper functions** `current_company_id()` and `is_manager()` (security definer) used by RLS.
- **RLS on every table**: employees see their own rows; managers/owners see everything in their `company_id`; nobody sees another company. Write both `USING` and `WITH CHECK`.
- **Check-in RPC `check_in(lat, lng, accuracy, method, branch_id)`**: computes distance to branch with Haversine **server-side**, rejects if outside radius or accuracy is worse than threshold, computes late minutes from the assigned shift, inserts the log. Employees cannot `INSERT` into `attendance_logs` directly.
- **Break RPCs `start_break()` / `end_break()`**: enforce one break per day and cap at 60 minutes.
- **Leave RPC `decide_leave(id, approve, note)`**: manager-only, deducts balance atomically, rejects if balance insufficient (for annual leave).

---

## 5. Functional requirements

Format: **FR-x.y** requirement → **AC** acceptance criteria. Use the wording as test cases.

### 5.1 Auth & onboarding
- **FR-1.1** Email/password sign-up, login, password reset (Supabase Auth).
  **AC:** After sign-up the `employees` row exists immediately (created by trigger). No client-side upsert needed.
- **FR-1.2** Role-based routing: manager/owner → `/dashboard`, employee → `/home`.
  **AC:** Role is read from the `employees` table after login; a manager email never lands on the employee view.
- **FR-1.3** First owner sign-up creates a company and a 3-step setup wizard: company info → add first branch (map pin + radius) → invite employees.
- **FR-1.4** Employee invites by email/link; invited users are attached to the correct `company_id`.
- **FR-1.5** Auth state guard: launching the app must happen **once per user session** (guard on user id; handle `INITIAL_SESSION`; do not fire app-launch on unconfirmed email).
  **AC:** No auth loop on signup; no double-initialisation (Playwright test).

### 5.2 Geo-fenced + biometric check-in (employee, mobile)
- **FR-2.1** One big Check-in / Check-out button on `/home`, showing today's shift, status, and live timer.
- **FR-2.2** Check-in is enabled **only** when the browser location is inside a branch radius. Show distance to branch and a clear "You are outside the work area" state.
- **FR-2.3** Require a **biometric confirmation** (WebAuthn user verification) before submitting check-in/out. Fallback to QR scan (rotating QR shown on the manager screen at the branch) when biometrics/GPS are unavailable.
- **FR-2.4** Server validates: distance ≤ radius, GPS accuracy ≤ configurable threshold (default 50 m), one check-in per day, timestamp from the **server**, not the device.
- **FR-2.5** Basic anti-spoofing: reject accuracy = 0 / impossible jumps, flag suspected mock location for manager review (`notes`).
- **FR-2.6** Late/early detection against the shift + grace minutes.
- **FR-2.7** Works offline-tolerant: if the network drops, show a clear error (do not silently queue a check-in).
  **AC:** Check-in from outside the geofence fails server-side even if the client is tampered with.
  **Caveat to document in README:** a web app cannot read raw fingerprints/face data; WebAuthn confirms that the **device owner** passed their phone's biometric. That is the intended design.

### 5.3 Break tracker
- **FR-3.1** Single break per day, max **60 minutes**. Start/End buttons with a live countdown.
- **FR-3.2** Auto-end and flag when 60 minutes is exceeded; excess minutes are shown to the manager.
- **FR-3.3** Break time is excluded from worked minutes.
  **AC:** Second break attempt on the same day is rejected with a clear message.

### 5.4 Shift planning & countdown
- **FR-4.1** Manager creates shift templates and assigns them on a weekly drag-and-drop/calendar grid; supports overnight shifts.
- **FR-4.2** Employee sees "time until shift starts / ends" countdown on `/home`.
- **FR-4.3** Conflict detection (double assignment, leave overlap).
- **FR-4.4** Replace the old alert-stub: the "Assign shift" action opens a real modal/form.

### 5.5 Leave management
- **FR-5.1** Employee requests leave (type, dates, reason, optional attachment e.g. medical certificate).
- **FR-5.2** Manager approves/rejects with a note; balance deducted atomically; employee notified (in-app + WhatsApp).
- **FR-5.3** Leave rules from the labor-law engine (Section 7): balance, sick-leave pay tiers, minimum notice, overlap checks.
- **FR-5.4** Calendar view of who is off, per team.
  **AC:** Approve/reject works for UUID ids (no integers ever sent as ids).

### 5.6 Manager dashboard
- **FR-6.1** Real-time (Supabase Realtime) tiles: present now, late, absent, on break, on leave.
- **FR-6.2** Live "who is where" list with check-in time and distance.
- **FR-6.3** Alerts panel: late arrivals, missed check-outs, contracts expiring, leave requests pending, over-limit breaks.
- **FR-6.4** Charts: attendance trend, lateness by employee, overtime hours.
- **FR-6.5** "Unlinked accounts" banner: list of users whose employee profile is incomplete (department/position missing) — queries the `employees` table only (the Supabase admin API is **never** called from the browser).

### 5.7 Employee management & profiles
- **FR-7.1** CRUD employees; fields in Section 4; iqama/ID expiry tracking with alerts.
- **FR-7.2** Employee profile page: personal info, contract, attendance history, leave balance, payslips, documents.
- **FR-7.3** Search, filter by department/status, export to Excel.

### 5.8 Contract management
- **FR-8.1** Contracts with type (fixed/indefinite), dates, probation, document upload.
- **FR-8.2** Renewal alerts at **90 / 60 / 30 / 7 days** before end (cron job → in-app + WhatsApp to manager).
- **FR-8.3** Probation end reminders (Saudi law: 90 days, extendable to a maximum of 180 by agreement).

### 5.9 Payroll & finance
- **FR-9.1** Monthly payroll run: base + allowances + overtime − deductions (absence, unpaid leave, GOSI employee share where applicable) = net. Manager reviews → approves → marks paid.
- **FR-9.2** Payslip PDF (Arabic + English).
- **FR-9.3** Finance page: bills (add/edit/pay), simple monthly cash-out summary. Buttons must call **defined** handlers (no orphaned calls).
- **FR-9.4** Export payroll to Excel (Mudad/WPS-friendly column layout as a stretch goal).

### 5.10 Reports (PDF + Excel)
Daily attendance, monthly attendance per employee, lateness/absence, leave summary, overtime, contract expiry, payroll summary.
- **AC:** Arabic text renders correctly shaped and right-to-left in PDFs.

### 5.11 WhatsApp alerts
Provider: WhatsApp Business Cloud API via server route. Use approved message templates.
Events: late check-in (to manager), leave request/decision, contract expiring, payslip ready, shift reminder (to employee).
Per-company toggles and per-employee opt-out. All sends logged in `notifications`.
If credentials are missing, the app must still run (log "WhatsApp disabled") — no crashes.

### 5.12 Humain AI assistant
Chat panel (manager + employee), server route `/api/humain` calling Claude. **API key never reaches the browser.**
Role-aware context: employees can only ask about their own data; managers about their company. Pass only the data needed for the question.
Capabilities: answer attendance/leave questions, explain Saudi labor law items (with a "not legal advice — verify with HRSD/lawyer" note), summarise the week, draft leave decisions.
Rate-limit per user. Log requests (no secrets) for debugging.
Respond in the user's language (Arabic/English).

### 5.13 Settings
Company profile, branches (map picker + radius), shifts, work week/weekends, public holidays (including Eid/National Day presets), grace minutes, GPS accuracy threshold, labor-law config, notification toggles, language.

---

## 6. Demo Mode (keep it — it is a core feature)

- Login page has **Employee Demo** and **Manager Demo** buttons that run entirely on local seed data, with **no Supabase calls**.
- A global `DEMO_MODE` flag makes every write action local-only (check-in/out, breaks, leaves, contracts, add employee, payslips, bills).
- Demo banner is always visible; demo data is cleared on real login so seeded keys never collide with real UUIDs.
- Also used automatically when Supabase is unreachable/paused (free tier pauses projects): show a friendly "Live database unavailable — Demo Mode" notice instead of "Failed to fetch".
- Finance must work in Demo Mode too (it is a normal route now).

---

## 7. Saudi Labor Law engine (config-driven)

Implement as `lib/labor-law/` with a single typed config object so values can be edited without touching logic. **Add a visible disclaimer** in the UI/reports: "Defaults reflect the Saudi Labor Law as commonly applied; verify against current regulations." Unit-test every rule.

| Rule | Default |
|---|---|
| Working hours | 8 h/day, 48 h/week |
| Ramadan hours (Muslim employees) | 6 h/day, 36 h/week (toggle by Hijri date) |
| Weekly rest | Friday (Saturday as company weekend default) |
| Overtime pay | 150% of hourly basic wage |
| Annual leave | 21 days; 30 days after 5 consecutive years |
| Sick leave | 30 days full pay → next 60 days at 75% → next 30 days unpaid (per year) |
| Probation | ≤ 90 days, extendable once up to 180 total |
| End-of-service award | ½ month per year for first 5 years; 1 month per year after (resignation reductions configurable) |
| Notice period | 60 days (employee-initiated: 30 days) — configurable |
| Public holidays | Eid al-Fitr, Eid al-Adha, Saudi National Day (+ configurable) |

Expose helpers: `calcOvertime()`, `calcAnnualLeaveEntitlement()`, `calcSickLeavePay()`, `calcEndOfService()`, `isRamadan(date)`.

---

## 8. Known bugs from previous versions — MUST NOT be reintroduced

Add a regression test or lint rule for each where possible.

1. **Silent NOT NULL failure:** `employees.nationality` was NOT NULL without default, so inserts silently failed, no employee row existed, and every FK insert (attendance, leaves) failed confusingly. → All client-omittable columns are nullable/defaulted; employee provisioning is done **server-side by trigger**; every Supabase call's `error` is checked and **surfaced to the user** (toast) and logged — never swallowed.
2. **UUIDs in inline handlers:** UUIDs interpolated into `onclick` strings broke quoting. → Use React props/closures (or `data-*` attributes) — never string-built handlers. Never send integers where UUIDs are expected.
3. **Supabase admin API from the browser:** CORS-blocked with the anon key. → Use normal table queries, `signUp`, or server routes with the service role.
4. **Fragile DB triggers:** NOT NULL columns + triggers caused signup failures. → Triggers use `EXCEPTION WHEN OTHERS` guards and nullable columns.
5. **Auth double-launch / auth loop:** `onAuthStateChange` fires immediately and fires `SIGNED_IN` before email confirmation. → Guard by last launched user id, handle `INITIAL_SESSION`.
6. **Wrong role routing:** managers landed on the employee view because the role wasn't read from the DB. → Resolve role from `employees.role` before routing.
7. **Demo key / UUID collisions:** hardcoded demo ids conflicted with real DB rows. → Clear demo state on real login; demo data lives in a separate store.
8. **Orphaned/undefined handlers:** `FIN_saveBill()` was called but never defined. → TypeScript + ESLint (`no-undef`, `no-unused-vars`) + a CI grep for unused exports.
9. **Dead code after refactors:** old inline finance functions kept hitting Supabase after Finance moved. → Delete superseded code in the same PR; run `knip`/`ts-prune` to find dead exports.
10. **Embedding one HTML app into another:** caused duplicate declarations and CSS collisions. → Solved by proper component architecture (no iframe, no single-file bundling).
11. **Free-tier pausing → "Failed to fetch":** → Demo Mode fallback + friendly connectivity error.
12. **Leave approve/reject type errors:** integer vs UUID. → Typed DB client (generate types with `supabase gen types`).

---

## 9. Non-functional requirements

- **Security:** RLS everywhere; no service-role key in the client; input validation with Zod on every API route; rate limits on `/api/humain` and auth; audit log for approvals, salary edits, role changes; PDPL-aware (store minimum personal data, allow export/delete of an employee's data).
- **Performance:** dashboard first load < 3 s on 4G; paginate lists > 50 rows.
- **Accessibility/UX:** 44 px touch targets, RTL-correct icons/layout, proper empty/loading/error states on every screen, toasts for every action result.
- **Reliability:** every async action has a loading state and a visible error message.
- **Quality gates:** `tsc --noEmit`, ESLint, Vitest, and Playwright must pass before each phase is marked done.
- **Observability:** structured server logs; optional Sentry.

---

## 10. Phased delivery plan (tasks for OpenCode)

### Phase 1 — Foundation
- [ ] Scaffold Next.js + TS + Tailwind + shadcn + next-intl (ar/en, RTL/LTR switch).
- [ ] Design tokens (brand colors, gradient buttons, glass cards), layout shells for manager and employee.
- [ ] Supabase client (browser + server), generated types, `.env.example`.
- [ ] Migrations from Section 4 + trigger + helper functions + RLS + seed data.
- [ ] Auth pages, role routing, auth guard, setup wizard.
- [ ] Demo Mode infrastructure (flag, seed store, banner, login buttons).
**Done when:** sign up → employee row exists → correct dashboard loads, in both languages; demo buttons work with no DB.

### Phase 2 — Core attendance
- [ ] Branches + geofence settings (map picker).
- [ ] `check_in` / `check_out` RPCs, Haversine validation, WebAuthn flow, QR fallback.
- [ ] Employee home screen (button, timer, shift countdown).
- [ ] Break tracker (60 min, one per day).
- [ ] Manager live dashboard + realtime + alerts.
**Done when:** check-in outside radius is rejected server-side; break rules enforced; manager sees events live.

### Phase 3 — HR workflows
- [ ] Employee management + profile.
- [ ] Shift templates + weekly planner + conflict detection.
- [ ] Leave requests/approvals + labor-law engine + balances + calendar.
- [ ] Contracts + renewal-alert cron.
**Done when:** all leave and contract acceptance criteria pass in Playwright.

### Phase 4 — Money & reports
- [ ] Payroll run + payslips (overtime, deductions).
- [ ] Finance page (bills) as native route.
- [ ] PDF/Excel reports with correct Arabic.
**Done when:** a sample month produces correct payslips and a valid Arabic PDF.

### Phase 5 — Integrations & AI
- [ ] WhatsApp Cloud API integration + templates + opt-outs.
- [ ] Humain assistant (server proxy, role-scoped context, rate limit).
- [ ] Notifications center (in-app).
**Done when:** each alert event delivers (or logs "disabled") without errors; Humain answers only within the user's permitted data.

### Phase 6 — Polish & launch
- [ ] PWA install, icons, offline shell, splash.
- [ ] Full e2e test pass, accessibility pass, performance pass.
- [ ] README, deployment guide (Vercel + Supabase), seed/reset scripts, `docs/DECISIONS.md`.
- [ ] Deploy and smoke-test production.

---

## 11. Future roadmap (do not build now; keep the architecture ready)

Multi-tenant self-serve onboarding and billing (Stripe/Moyasar/HyperPay), Mudad/WPS file export, GOSI and Qiwa integrations, native wrapper (Capacitor), facial-recognition kiosk mode, expense claims, performance reviews.

---

## 12. Definition of done (whole project)

1. Every FR's acceptance criteria pass.
2. No item in Section 8 can recur (tests/lint in place).
3. App runs in Demo Mode with zero setup and in Live Mode with Supabase.
4. Arabic RTL and English LTR are both fully usable, including PDFs.
5. Secrets never appear in client bundles (verified).
6. README lets Omar deploy it by following copy-paste steps.

---

## 13. Immediate first prompt to give OpenCode

> Read `ATTENDAI_SPEC.md` fully. Start **Phase 1**. Create the project, apply the Section 4 migrations, implement auth with the role routing and auth guard, and add Demo Mode. Ask me only if a decision is truly blocked; otherwise decide, record it in `docs/DECISIONS.md`, and continue. When Phase 1's acceptance criteria pass, summarise what you did and what I need to do manually (e.g., run SQL, set env vars), then wait for me to say "continue" before Phase 2.
