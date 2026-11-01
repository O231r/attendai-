// Performance crawl: measures first-load transfer size (all bytes and
// JS bytes) for the key screens against a running production server.
//
// Usage: node scripts/perf-crawl.mjs [BASE]   (default http://localhost:3210)
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:3210';

const ROUTES = [
  'en/login',
  'ar/login',
  'en/dashboard',
  'en/employees',
  'en/payroll',
  'en/reports',
  'en/settings',
  'ar/home',
];

async function measure(browser, route, { enter }) {
  const context = await browser.newContext();
  // Measure the true network first-load: cache- or service-worker
  // served entries report transferSize=0 and would be counted as
  // their (larger, uncompressed) encodedBodySize instead.
  await context.addInitScript(() => {
    // Runs in the browser page, where navigator exists.
    // eslint-disable-next-line no-undef
    Object.defineProperty(navigator, 'serviceWorker', {
      get: () => ({ register: () => Promise.resolve({ scope: '' }), getRegistration: () => Promise.resolve(undefined) }),
    });
  });
  const page = await context.newPage();
  if (enter) {
    await page.goto(`${BASE}/en/login`);
    await page.getByRole('button', { name: /Manager workspace/i }).click();
    await page.waitForURL(/dashboard/);
    await page.goto(`${BASE}/${route}`);
  } else {
    await page.goto(`${BASE}/${route}`);
  }
  await page.waitForLoadState('networkidle');
  // transferSize (encoded bytes) from the browser's own timing data.
  const { total, js } = await page.evaluate(() => {
    let total = 0;
    let js = 0;
    for (const e of performance.getEntriesByType('resource')) {
      const size = e.transferSize || e.encodedBodySize || 0;
      total += size;
      if (e.initiatorType === 'script' || e.name.endsWith('.js')) js += size;
    }
    const doc = performance.getEntriesByType('navigation')[0];
    total += doc?.transferSize ?? 0;
    return { total, js };
  });
  await context.close();
  return { route, kb: Math.round(total / 1024), jsKb: Math.round(js / 1024) };
}

const browser = await chromium.launch();
const rows = [];
for (const route of ROUTES) {
  const needsDemo = !route.includes('login');
  rows.push(await measure(browser, route, { enter: needsDemo }));
}
await browser.close();

rows.sort((a, b) => b.kb - a.kb);
for (const r of rows) {
  console.log(`${String(r.kb).padStart(6)} kB total  ${String(r.jsKb).padStart(5)} kB js   ${r.route}`);
}
