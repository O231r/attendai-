import { test, expect } from '@playwright/test';

/**
 * Phase 1 e2e: Demo Mode works with zero setup
 * (no Supabase needed) and the RTL/LTR switch
 * flips the document direction.
 */

test.describe('Demo Mode (FR-1.5, Section 6)', () => {
  test('employee demo reaches /home with no auth loop', async ({
    page,
  }) => {
    await page.goto('/ar/login');
    await page
      .getByRole('button', { name: /Employee workspace|Employee Demo|نسخة الموظف|مساحة الموظف/ })
      .click();
    await expect(page).toHaveURL(/\/ar\/home/);
    // Demo banner is always visible in demo mode
    await expect(page.getByText(/الوضع المحلي|هذا الجهاز/).first()).toBeVisible();

    // Direct navigation does not loop back to login
    await page.goto('/ar/home');
    await expect(page).toHaveURL(/\/ar\/home/);
  });

  test('manager demo reaches /dashboard', async ({ page }) => {
    await page.goto('/en/login');
    await page
      .getByRole('button', { name: /Manager workspace|Manager Demo|مساحة المدير/ })
      .click();
    await expect(page).toHaveURL(/\/en\/dashboard/);
    await expect(page.getByText(/Local Mode — every change saves/i).first()).toBeVisible();
  });

  test('demo check-in works end-to-end on the home screen', async ({
    page,
  }) => {
    await page.goto('/en/login');
    await page
      .getByRole('button', { name: /employee workspace|employee demo|مساحة الموظف/i })
      .click();
    await expect(page).toHaveURL(/\/en\/home/);
    const checkIn = page.getByRole('button', {
      name: /check in/i,
    });
    // Demo screens render after the local store mounts.
    await expect(checkIn).toBeVisible({ timeout: 15_000 });
    await checkIn.click();
    await expect(
      page.getByRole('button', { name: /check out/i })
    ).toBeVisible();
  });

  test('manager can approve a pending leave request (FR-5.2)', async ({
    page,
  }) => {
    await page.goto('/en/login');
    await page
      .getByRole('button', { name: /manager workspace|manager demo|مساحة المدير/i })
      .click();
    await expect(page).toHaveURL(/\/en\/dashboard/);

    // The demo screens render after the store mounts, so wait
    // for the first Approve button before counting.
    const firstApprove = page.getByRole('button', { name: 'Approve' }).first();
    await expect(firstApprove).toBeVisible();

    const before = await page.getByRole('button', { name: 'Approve' }).count();
    expect(before).toBeGreaterThan(0);

    await firstApprove.click();

    // The decided request leaves the pending list.
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(
      before - 1
    );
  });

  test('one break per day is enforced in the demo (FR-3.1)', async ({
    page,
  }) => {
    await page.goto('/en/login');
    await page
      .getByRole('button', { name: /employee workspace|employee demo|مساحة الموظف/i })
      .click();
    await expect(page).toHaveURL(/\/en\/home/);

    const start = page.getByRole('button', { name: /start break/i });
    await start.click();
    await expect(page.getByRole('button', { name: /end break/i })).toBeVisible();
    // Starting again is impossible — the control is replaced.
    await expect(start).toHaveCount(0);
  });
});

test.describe('RTL/LTR switch (Section 1 differentiator)', () => {
  test('switching language flips dir and locale prefix', async ({
    page,
  }) => {
    await page.goto('/en/login');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    await page.getByLabel('Language').click();
    await page
      .getByRole('button', { name: 'العربية', exact: true })
      .click();

    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page).toHaveURL(/\/ar\/login/);
    await expect(page.getByText(/مساحة العمل|هذا الجهاز/).first()).toBeVisible();
  });
});
