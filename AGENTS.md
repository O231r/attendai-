<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AttendAI — design rules

These are binding for every screen, component and style change. They come from the
`taste-skill` app-screen chapter (a study of 23 real product screens) and they
**supersede the glassmorphism / gradient direction in `ATTENDAI_SPEC.md` §2**, which is
what made this app look like a generated dashboard. Where a rule below and the spec
disagree, the rule wins; the spec's functional requirements are untouched.

The gate that checks these rules is "Verify the design" at the end of this file. A
screen is done when the inspector reports 0 FAIL and every WARN is defensible in one
sentence.

## What this product is

Arabic-first attendance and HR for Saudi SMBs. The manager opens the board once a day
and works in it for an hour at payroll; the employee opens it on a phone, in Arabic, in
sunlight, in ten seconds. Every screen is judged against both.

Each screen answers one question, and the biggest thing on it must be the answer:

| Screen | Its one question | Most frequent job |
| --- | --- | --- |
| `/dashboard` | Who is here now, and what needs a decision today? | Act on the first alert |
| `/attendance` | Did everyone clock in on time? | Correct a day's log |
| `/leaves` | Who is waiting on me? | Approve or reject a request |
| `/employees` | Who works here, and is each profile complete? | Add or edit a person |
| `/payroll` | What do I owe this month, and does it reconcile? | Run and approve the payroll |
| `/finance` | Do the payroll books balance? | Post or inspect a journal entry |
| `/reports` | What is the number for the labour office? | Export a period |
| `/contracts` | Which contracts expire next? | Renew one |
| `/ai` | Which flags do I dismiss or confirm? | Review the oldest flag |
| `/settings` | Is the company configured correctly? | Fix one setting |
| employee `/home` | Am I checked in right now? | Check in / check out |

## The face

- **Type.** Two families, one job each: `IBM Plex Sans Arabic` carries Arabic,
  `Plus Jakarta Sans` carries Latin. That is the product's identity, since almost no
  dashboard has an Arabic text face. Weights 400/500/600/700 only; **800 is banned**
  (it was the loudest single tell). The h1 is a noun at 24/700. No hero type, no
  greeting with an emoji.
- **Scale.** 12 / 13 / 14 / 16 / 20 / 24. Body and data `text-sm` 14, secondary `text-13`
  13, meta and table headers `text-xs` 12, card titles `text-base` 16, page title and KPI
  values `text-2xl` 24, the one answer figure 30. **Nothing below 11px**, and Arabic needs
  12px to stay legible. Tailwind has no 13 by default (`--text-13` is declared in
  `@theme`); without it every "secondary 13" line silently becomes `text-xs`, and the
  screen ends up setting its *content* in meta — which is what happened here before the
  redesign, 48-80% of characters at 12px. So 12 is only for a `<dt>` label, a `<th>`, a
  badge, a chip, a counter like "showing 3 of 12", a chart legend or a bottom-bar label.
  Anything a person reads as a sentence, including the second line of a data row, is 13.
- **Figures.** `tabular-nums` on every number in a column, a KPI or a total. SAR with 2
  decimals, rates with 1, counts with none, thousands separators always, a sign on every
  change. Right-aligned, one right edge per row.
- **Colour.** One hue, petrol teal `--color-data`, and it goes on **data** (the main
  series, today's lane, the current period), not on chrome. Status keeps its own semantic
  colours. The primary button carries the brand gradient (amended below). About 3% of the pixels are
  coloured; a screen with charts and no hue on its data reads as a kit.
- **Ground.** Alive (amended 2026-12-28 at the owner's direction): `--color-ground` under
  everything with a soft ambient brand wash, glass surfaces (`backdrop-blur`) on the shell,
  floating panels and KPI cards, brand gradients on primary actions and data, and soft
  resting shadows. Gradients stay inside the petrol-teal family plus semantic status
  colours; indigo and violet remain banned.

> **Amendment 2026-12-28 (owner decision):** the dashboard direction evolved from flat to
> lively — professional interactive dashboards with ambient gradient ground, glass shell
> and panels, gradient primary actions and animated figures. Structural rules (fonts,
> type scale, RTL logical utilities, DOM contracts, print) are unchanged.

## Structure

- **Shell.** Desktop: a 240px sidebar **on the page ground**, separated by one 1px
  hairline, `sticky top-0` (it must not move when the page scrolls, which is the owner's
  standing requirement). The active item is a brand-gradient pill (amended 2026-12-28), never a left accent bar. Rows on a 40px pitch, 16px outline icons, labels 14/500.
  Product mark and name at the top, the company (the scope) under it, the account row at
  the bottom.
- **Phone.** A top bar (product, screen name, bell, language) plus a bottom bar of five
  destinations and a **More** sheet holding the rest. Never a nav strip whose last label
  is sliced by the screen edge. Touch targets 44px or larger, margins 16px. The bottom bar
  is edge-to-edge by design, so at 390px its first and last labels sit ~7px from the screen
  edge; that is the one place the inspector's `edge-text` rule does not apply (page content
  still keeps 16px).
- **Canvas.** One gutter (16px), one left edge shared by the title, the card titles and
  the first column, and content that runs to the canvas's full width at desktop with no
  dead strip on either side. A block of 5 columns or fewer, or 6 rows or fewer, is about
  760px wide and pairs with the next block instead of spanning the canvas.
- **Cards.** Border **and** a soft shadow together (amended 2026-12-28); menus, dialogs
  and popovers float further. One radius family: card 16, control 10, chip a full
  pill, nested radii stepping down. Padding 20. A card stretches to its neighbour's
  height only when it has content to fill; otherwise `items-start`.
- **KPIs.** Individual glass cards, each with a gradient icon chip (amended 2026-12-28 at the owner's direction: lively dashboards over the earlier flat treatment); label above value. The answer figure leads at 30 and is at least 1.3 times its siblings.
- **Deltas.** Optional, 12-14px, with its window in words ("vs last month"). Colour means
  good or bad, not up or down; a zero or undefined change is grey, or "+4 (new)".
- **Tables.** Sentence-case 12px grey headers, no header band, no zebra, 1px row rules
  one step lighter than the card border. The identity column takes a third to a half of
  the width and is never the one truncated. One status mark per row. Red is a signal, not
  a texture: it marks the exception, never a normal deduction.
- **Lists.** `main ul.divide-y > li` is the row-list contract. Rows are 44-48px
  single-line, 72px two-line. Overview lists show 4-6 rows and end with "View all", never
  pagination. **Truncation is for names only**: a second line that carries data — a start
  and end date, a total, a reason — wraps instead of ending in an ellipsis, because
  clipping it hides the thing the row exists to report. Check `scrollWidth > clientWidth`
  on every screen at 390px; Arabic words are wider than Latin ones.
- **The signature element** (this product only): the **day lane** on the live board, each
  present employee's day as one 20px strip from clock-in through break to clock-out, in
  and out as marks, the break hatched, an open lane while still working, lateness marked
  in the notice ink. Nothing else on the screen may compete with it.

## States

- A real zero prints as `0` or `SAR 0.00`; a missing value is a grey dash, never `--` at
  full size.
- An empty block keeps its frame and its header and adds one sentence spanning the block;
  an empty chart draws its zero line. Same at screen level: the early `return` for an empty
  list renders the h1 and the screen name above the empty state — a screen that loses its
  title when it has no rows tells the manager nothing about where they are. Say in the hint
  what will appear there and when.
- Loading is the final layout with flat grey bars at each value's real size: no shimmer
  gradient, no layout shift when the data lands.
- An error belongs inside the block that failed: what failed, when the data was last
  good, and a Retry.
- Local Mode is stated once, in one quiet line, and its controls never overlap its text
  at any width.

## RTL and accessibility

- `<html dir>` is the mirror. Use logical utilities (`ps-`/`pe-`, `start-`/`end-`,
  `text-start`/`text-end`, `ms-`/`me-`); a physical `left-`/`right-` has to be justified.
- Directional glyphs (`←`, `→`) never mirror: keep them out of JSX text and message strings. Point with layout, not arrows.
- A number range (`08:00–17:00`, `90–180`) is two numbers around a neutral sign, so it reverses in RTL: render it inside `<bdi dir="ltr">`, or write it with Arabic-Indic digits, which hold their order.
- One digit system per language. Arabic screens use Arabic-Indic numerals for every value — `formatNumber`/`formatMinutes`/`formatMonth` in JSX, `٩٠` rather than `90` in message strings. Two things stay Latin on purpose: identifiers (`F2`, `256×256`, file names, coordinates) and the 24-hour clock ranges in the planner and shift chips, which are compact tokens, not prose.
- Every interactive element has a visible `:focus-visible` ring and an accessible name:
  its label, or `aria-label` when it shows only an icon.
- **Measure `scrollWidth` against `innerWidth` at 390px in both directions.** A grid that
  names only `xl:grid-cols-2` has one implicit `auto` track below that breakpoint, and an
  `auto` track sizes to max-content — so a chart with a scrolling inner row makes the whole
  page wider than the phone. Name the base track (`grid-cols-1`, which is
  `minmax(0,1fr)`) whenever a child may clip or scroll. The overflow itself is
  symmetric — the English dashboard measured the same 644px — but only RTL shows it in a
  fold screenshot, because the page shifts left and the empty half reads as background.
  `e2e/responsive-overflow.spec.ts` asserts it at 390 and 768, both locales.
- One skip link to `#main`. Every text tier reaches 4.5:1 on the surface it sits on,
  placeholders included. No emoji as UI.

## Do not break

- **DOM contracts the crawls and e2e assert:** `main ul.divide-y > li`, `tbody tr`,
  `#report-print tbody tr`, `#report-summary ul li`, `#finance-ledger`, `#ledger-month`,
  `#ledger-accrued`, `#ledger-owed`, `#ledger-paid`, `#ledger-balance`, `#ledger-entries`,
  `[data-entry="payroll_accrual"]`, `[data-entry="payroll_payment"]`,
  `[data-total="debit"]`, `[data-total="credit"]`, `#report-print`, `#payslip-print`,
  `#new-shift-form` and `button[form="new-shift-form"]`, `#assign-shift-form`,
  `#contract-form`, `img[data-avatar]`, `data-testid="demo-skeleton"`,
  `[data-sonner-toast]`, `.leaflet-container`, the duplicated desktop and mobile nav
  (every nav label stays in the DOM), and `<html dir>`.
- Styling only: **no change to backend logic, APIs, authentication or database schemas**
  in a design task, and no new dependencies.
- Print (`@media print` in `globals.css`), the payslip and the report export stay clean
  A4 with correct Arabic shaping.
- **Line endings are per file, not per repo** — several components are CRLF and the
  message catalogs are LF. `sed -i` rewrites the whole file in the platform's endings, so
  a one-line fix arrives as a 241-line diff that hides the real change in review. Patch
  one string at a time (or check `git diff --numstat` afterwards: if additions equal the
  file's line count, you flipped the endings and must put them back).

## Verify the design

```bash
npm run typecheck && npm run lint && npm test && npm run check:a11y
node <taste-skill>/scripts/lint.mjs --app app components lib
node <taste-skill>/scripts/inspect.mjs <screen> --app --out .taste-skill/after/<screen>
```

The inspector cannot log in. Serve Local Mode through the throwaway proxy that injects
the browser store: `node taste-proxy.mjs --state demo-manager.json --role manager
--port 3100`, then inspect `http://localhost:3100/<locale>/<screen>`. Always pass `--app`,
and pass it to the before run and the after run alike: without it the inspector judges this
product by the marketing-page ruleset (it wants six photographs and 16px body copy on the
payroll screen), and a run that drops the flag looks like a regression. Read the
screenshots it lists, at 1440, 768 and 390, before claiming a screen is done: a problem
visible in a screenshot is real whatever the code says. Then run the full
`npm run verify` with the dev server stopped.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
