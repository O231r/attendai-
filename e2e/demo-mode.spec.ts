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
      .getByRole('button', { name: 'نسخة الموظف التجريبية' })
      .click();
    await expect(page).toHaveURL(/\/ar\/home/);
    // Demo banner is always visible in demo mode
    await expect(page.getByText(/الوضع التجريبي/)).toBeVisible();

    // Direct navigation does not loop back to login
    await page.goto('/ar/home');
    await expect(page).toHaveURL(/\/ar\/home/);
  });

  test('manager demo reaches /dashboard', async ({ page }) => {
    await page.goto('/en/login');
    await page
      .getByRole('button', { name: 'Manager Demo' })
      .click();
    await expect(page).toHaveURL(/\/en\/dashboard/);
    await expect(page.getByText('Present now')).toBeVisible();
    await expect(page.getByText(/demo mode/i)).toBeVisible();
  });

  test('demo check-in works end-to-end on the home screen', async ({
    page,
  }) => {
    await page.goto('/en/login');
    await page
      .getByRole('button', { name: /employee demo/i })
      .click();
    await expect(page).toHaveURL(/\/en\/home/);
    const checkIn = page.getByRole('button', {
      name: /check in/i,
    });
    await expect(checkIn).toBeVisible();
    await checkIn.click();
    await expect(page.getByRole('button', { name: /check out/i })).toBeVisible();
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
    await expect(page.getByText('مرحباً بعودتك')).toBeVisible();
  });
});
