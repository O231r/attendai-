import { test, expect } from '@playwright/test';

/**
 * Nothing else in the suite measures layout, and the bug it guards is
 * invisible to every other gate: a grid that names only `xl:grid-cols-2`
 * has one implicit `auto` track below that breakpoint, an `auto` track
 * sizes to max-content, and a chart with an `overflow-x-auto` row then
 * makes the whole page wider than the phone. It showed in Arabic first,
 * because RTL overflow pushes the page left, where a screenshot looks
 * empty rather than broken.
 */

const EMPLOYEE_ROUTES = ['home', 'me/shifts', 'me/leaves', 'me/profile'];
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

async function enterDemo(page: import('@playwright/test').Page, locale: string, kind: 'employee' | 'manager') {
  await page.goto(`/${locale}/login`);
  const label =
    kind === 'employee'
      ? /employee workspace|employee demo|مساحة الموظف/i
      : /manager workspace|manager demo|مساحة المدير/i;
  await page.getByRole('button', { name: label }).click();
  await page.waitForURL(new RegExp(`/${locale}/${kind === 'manager' ? 'dashboard' : 'home'}`));
}

for (const width of [390, 768]) {
  test.describe(`no horizontal overflow at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    // Eleven routes, each compiled on demand by `next dev`.
    test.setTimeout(240_000);

    for (const locale of ['ar', 'en']) {
      test(`${locale}: employee screens fit`, async ({ page }) => {
        await enterDemo(page, locale, 'employee');
        for (const route of EMPLOYEE_ROUTES) {
          await page.goto(`/${locale}/${route}`);
          await expect(page).toHaveURL(new RegExp(`/${locale}/${route}$`), {
            timeout: 30_000,
          });
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth
          );
          expect(overflow, `/${locale}/${route}`).toBeLessThanOrEqual(1);
        }
      });

      test(`${locale}: manager screens fit`, async ({ page }) => {
        await enterDemo(page, locale, 'manager');
        for (const route of MANAGER_ROUTES) {
          await page.goto(`/${locale}/${route}`);
          await expect(page).toHaveURL(new RegExp(`/${locale}/${route}$`), {
            timeout: 30_000,
          });
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth
          );
          expect(overflow, `/${locale}/${route}`).toBeLessThanOrEqual(1);
        }
      });
    }
  });
}
