// Frontend smoke crawl: enters Demo Mode, visits every screen in both
// languages, and reports console errors, page exceptions, failed
// requests, HTTP errors and visible error text.
//
// Usage: node scripts/crawl-frontend.mjs [--shots]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = 'http://localhost:3000';
const SHOTS = process.argv.includes('--shots');
const SHOT_DIR = '.crawl-shots';

const EMPLOYEE_ROUTES = [
  'home',
  'me/attendance',
  'me/leaves',
  'me/shifts',
  'me/profile',
];

const MANAGER_ROUTES = [
  'dashboard',
  'attendance',
  'leaves',
  'employees',
  'shifts',
  'contracts',
  'payroll',
  'finance',
  'reports',
  'ai',
  'settings',
];

const AUTH_ROUTES = ['login', 'signup', 'reset'];

/** Noise that is expected / not our bug. */
const IGNORE = [
  /Download the React DevTools/i,
  /scroll-behavior/i,
  /favicon/i,
  /tile\.openstreetmap\.org/i, // offline tiles are cosmetic
];

function findProblems(errors) {
  return errors.filter((e) => !IGNORE.some((re) => re.test(e)));
}

async function visit(page, path, problems, label) {
  const errors = [];
  const onConsole = (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  };
  const onPageError = (e) => errors.push(`exception: ${e.message}`);
  const onFailed = (r) => {
    const url = r.url();
    if (!url.startsWith(BASE)) return;
    // Production <Link> prefetches are cancelled whenever the
    // crawler hard-navigates (goto); ERR_ABORTED is expected.
    if (r.failure()?.errorText === 'net::ERR_ABORTED') return;
    errors.push(`request failed: ${url.replace(BASE, '')}`);
  };
  const onResponse = (r) => {
    const url = r.url();
    if (!url.startsWith(BASE)) return;
    if (r.status() >= 400) {
      errors.push(`HTTP ${r.status()}: ${url.replace(BASE, '')}`);
    }
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('requestfailed', onFailed);
  page.on('response', onResponse);

  const response = await page.goto(`${BASE}${path}`, {
    waitUntil: 'networkidle',
  });
  await page.waitForTimeout(700);

  const status = response?.status() ?? 0;
  if (status >= 400) errors.push(`HTTP ${status} on navigation`);

  // Visible English/Russian-style error text leaking to the user
  const body = await page.locator('body').innerText().catch(() => '');
  if (/couldn.t load|server error|Internal Server Error|error occurred/i.test(body)) {
    errors.push('visible error page');
  }

  page.off('console', onConsole);
  page.off('pageerror', onPageError);
  page.off('requestfailed', onFailed);
  page.off('response', onResponse);

  const found = findProblems(errors);
  if (found.length) {
    problems.push({ label, path, errors: [...new Set(found)] });
    console.log(`  FAIL ${path}`);
    for (const e of [...new Set(found)]) console.log(`       ${e}`);
  } else {
    console.log(`  ok   ${path}`);
  }

  if (SHOTS) {
    await page.screenshot({
      path: `${SHOT_DIR}/${path.replace(/\//g, '_')}.png`,
      fullPage: true,
    });
  }
}

async function enterDemo(page, locale, role) {
  await page.goto(`${BASE}/${locale}/login`, { waitUntil: 'networkidle' });
  const name = role === 'manager' ? /Manager workspace|Manager Demo|مساحة المدير/ : /Employee workspace|Employee Demo|مساحة الموظف/;
  await page.getByRole('button', { name }).click();
  await page.waitForTimeout(900);
}

async function run() {
  if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const problems = [];

  // ---- Auth screens (no demo needed) ----
  for (const locale of ['en', 'ar']) {
    const page = await browser.newPage();
    for (const r of AUTH_ROUTES) {
      await visit(page, `/${locale}/${r}`, problems, `auth/${locale}/${r}`);
    }
    await page.close();
  }

  // ---- Demo screens ----
  for (const [role, routes] of [
    ['employee', EMPLOYEE_ROUTES],
    ['manager', MANAGER_ROUTES],
  ]) {
    for (const locale of ['en', 'ar']) {
      const page = await browser.newPage();
      await enterDemo(page, locale, role);
      for (const r of routes) {
        await visit(page, `/${locale}/${r}`, problems, `${role}/${locale}/${r}`);
      }
      await page.close();
    }
  }

  await browser.close();

  console.log(
    problems.length
      ? `\n${problems.length} screen(s) with problems`
      : '\nAll screens clean — no console errors, no failed requests.'
  );
  process.exit(problems.length ? 1 : 0);
}

run();