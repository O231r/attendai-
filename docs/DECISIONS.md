# DECISIONS — implementation decisions & spec deviations

Recorded per ATTENDAI_SPEC.md Section 0 rule 1. If code
and spec disagree, the spec wins — but these choices were
left open by the spec and are recorded here.

## Environment & tooling (Phase 1)

1. **Current package majors.** The spec named no versions.
   Installed with the then-current majors: Next.js 16.4,
   React 19.3, next-intl 4.x, Tailwind CSS 4.x
   (CSS-first config — no `tailwind.config.js`), Zod 4,
   Vitest 5, Playwright 1.64, Supabase JS 2.117 / SSR
   0.12, ESLint 10. The spec's stack table is unchanged
   in substance (Next.js App Router + TS, Tailwind,
   shadcn-style components, next-intl, Supabase, Vitest,
   Playwright).
2. **Tailwind v4** instead of v3: v4 is the current
   major and uses `@theme` in CSS. Logical properties
   (`ms-`, `me-`, `ps-`, `pe-`) work the same.
3. **Fonts via `<link>` to Google Fonts** instead of
   `next/font`: `next/font` fetches at build time and
   breaks offline builds; a `<link>` degrades gracefully
   and keeps the same brand fonts (Plus Jakarta Sans +
   IBM Plex Sans Arabic).
4. **shadcn/ui components are hand-authored** in
   `components/ui/` following the shadcn patterns
   (cva variants, `cn()`) rather than running the
   interactive CLI, which cannot run non-interactively.
5. **TypeScript pinned to 5.9.x** (not the 7.x line)
   for Next.js compiler-plugin stability.
6. **Leaflet + react-leaflet (OpenStreetMap)** for the
   branch map picker — no API key required, satisfies
   FR-1.3 "map pin + radius".
7. **next-intl 4 config layout.** In v4 the hooks are
   not exported directly: `Link`, `useRouter` and
   `usePathname` come from `createNavigation(routing)`
   (wrapped in `lib/navigation.ts`), and the file the
   Next.js plugin aliases to `next-intl/config` must
   default-export a **function**
   (`getRequestConfig`), not the routing object. So the
   config is split:
   - `i18n/routing.ts` → `defineRouting(...)` (used by
     middleware, layout, navigation)
   - `i18n/request.ts` → `getRequestConfig(...)` default
     export (plugin-aliased, loads `messages/*.json`)
8. **ESLint 10 flat config without `next/core-web-vitals`.**
   Loading `eslint-config-next` through `FlatCompat`
   crashes on ESLint 10 (`Converting circular structure
   to JSON`). The config composes `typescript-eslint`
   recommended + `eslint-plugin-react-hooks` directly.
   Next's own rules are not enabled; the Section 8
   regressions we care about are enforced by
   `scripts/check-orphans.mjs` instead.
9. **Employee personal pages live under `/me/*`.**
   Route groups (`(employee)` / `(manager)`) do not
   affect the URL, so an employee `/attendance` and a
   manager `/attendance` would resolve to the same path
   and fail the build. Manager screens keep the short
   top-level paths (`/attendance`, `/leaves`,
   `/shifts`, …) and the employee side uses
   `/me/attendance`, `/me/leaves`, `/me/shifts`,
   `/me/profile`. Employee home stays `/home`.

## Architecture

10. **Dual data layer.** `lib/data/live.server.ts`
    (Supabase, RLS-scoped, server-only) and
    `lib/data/demo.ts` (pure `select*(state)` selectors
    over the browser store) return the same shapes, so the
    view components are shared 100% between modes.
11. **Demo Mode renders on the client, behind a mount
    gate.** The demo store lives in `localStorage`, so it
    does not exist on the server: a Server Component cannot
    read it (`DEMO_NOT_ACTIVE`), and rendering it during
    hydration would mismatch the server HTML. Demo pages
    therefore return `<DemoScreen>` — server and first
    client render emit a skeleton, then once `DemoProvider`
    has read the store (`mounted`) the real screen renders
    from `selectDemo*`. The `attendai_demo` cookie only
    tells the server *which* screens to serve, never the
    data.
    Consequence: demo mutations (check-in, add bill,
    approve leave) survive navigation because the client
    owns the state — a server-regenerated seed could never
    do that.
12. **Demo ids are UUID-shaped** (`demoId()` generates
    random v4-shaped hex) and live only in
    localStorage, which is cleared on real login —
    collisions with real DB keys are impossible
    (bug #7).
12. **Phase-1 scope within the phase boundary.** The
   spec's phase plan puts check-in UI in Phase 2;
   Phase 1 ships the check-in/out + break API routes
   and RPCs (they are part of the Section 4
   migrations) and a working basic flow. WebAuthn
   biometric confirmation, QR fallback, geofence
   client gating polish, and Realtime arrive in
   Phase 2 as planned. Non-Phase-1 screens show
   honest "Arrives in Phase N" placeholders instead
   of fake pages (Spec Section 9: proper empty
   states).
13. **Finance is a normal route** (`/finance`) with
    server actions — never an iframe (Spec Section 3
    rule, bug #10).
14. **Email confirmation is disabled** in Supabase
    Auth settings (manual step in README) so first
    sign-up lands directly in the setup wizard. The
    session guard still checks `email_confirmed_at`
    (FR-1.5).
15. **Server Actions** for form writes (leave
    requests, leave decisions, bills, company/branch
    setup); REST route handlers for geolocation
    check-in/out and breaks (called from the
    geolocation flow).

## Product

16. **Brand**: indigo → cyan gradient primary,
    glassmorphism cards, light theme — per the
    spec's visual style section.
17. **Hijri date shown next to Gregorian** on the
    employee home header via
    `Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura')`.
18. **Demo seed data** includes intentionally
    incomplete profiles (Omar Al-Zahrani) so the
    "Unlinked accounts" banner (FR-6.5) is visible
    in the demo.

## Known Phase 1 limitations (by design)

- Supabase Realtime (FR-6.1) → Phase 2.
- Charts (FR-6.4) → Phase 2.
- WebAuthn + QR (FR-2.3) → Phase 2.
- Weekly drag-and-drop planner (FR-4.1) → Phase 3.
- Labor-law engine (`lib/labor-law/`) → Phase 3.
- Payroll, PDF/Excel reports → Phase 4.
- WhatsApp, Humain, notifications center → Phase 5.
- PWA manifest/service worker → Phase 6.
