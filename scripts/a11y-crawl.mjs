// Accessibility crawl: enters Local Mode, visits every screen in
// both languages, runs axe-core and reports violations per route.
//
// Usage: node scripts/a11y-crawl.mjs [BASE]   (default http://localhost:3000)
// Requires `npm run dev` (or a preview server) on that port.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const axeSource = readFileSync(AXE_PATH, 'utf8');

const BASE = process.argv[2] ?? 'http://localhost:3000';

const EMPLOYEE_ROUTES = ['home', 'me/attendance', 'me/leaves', 'me/shifts', 'me/profile', 'me/notifications'];
const MANAGER_ROUTES = [
  'dashboard', 'attendance', 'leaves', 'employees', 'shifts',
  'contracts', 'payroll', 'finance', 'reports', 'ai', 'settings',
  'notifications',
];

// WCAG 2.1 A + AA rule set; axe tags decide what runs.
const A11Y_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function enterWorkspace(page, role) {
  await page.goto(`${BASE}/${role.locale}/login`);
  const label = role.kind === 'manager'
    ? /Manager workspace|مساحة المدير/
    : /Employee workspace|مساحة الموظف/;
  await page.getByRole('button', { name: label }).click();
  await page.waitForURL(new RegExp(role.kind === 'manager' ? 'dashboard' : 'home'));
}

const results = [];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });

for (const role of [
  { kind: 'manager', locale: 'en' },
  { kind: 'employee', locale: 'ar' },
]) {
  const page = await context.newPage();
  await enterWorkspace(page, role);
  const routes = role.kind === 'manager' ? MANAGER_ROUTES : EMPLOYEE_ROUTES;
  for (const route of routes) {
    await page.goto(`${BASE}/${role.locale}/${route}`);
    // Wait for the local-mode store mount (banner carries it) and paint.
    await page.waitForTimeout(1200);
    await page.waitForLoadState('networkidle').catch(() => {});

    await page.evaluate(axeSource);
    // Runs in the browser page, where window/document exist.
    // eslint-disable-next-line no-undef
    const audit = await page.evaluate((tags) => window.axe.run(document, {
      runOnly: { type: 'tag', values: tags },
    }), A11Y_TAGS);

    if (audit.violations.length) {
      results.push({ route: `${role.locale}/${route}`, violations: audit.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.html.slice(0, 140)) })) });
    }
  }
  await page.close();
}

await browser.close();

if (!results.length) {
  console.log('accessibility crawl: 0 violations across', (EMPLOYEE_ROUTES.length + MANAGER_ROUTES.length) * 1, 'routes (2 locales)');
} else {
  for (const r of results) {
    console.log(`\n${r.route}`);
    for (const v of r.violations) {
      console.log(`  - ${v.id} (${v.impact}) ${v.nodes.length} node(s)`);
      for (const h of v.nodes.slice(0, 3)) console.log(`      ${h}`);
    }
  }
  process.exit(1);
}
