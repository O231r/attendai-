// Clicks through every interactive control in Demo Mode and reports
// anything that fails to produce the expected result.
//
// Usage: node scripts/crawl-interactions.mjs
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const BASE = 'http://localhost:3000';
const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ok    ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.log(
      `  FAIL  ${name}\n${err.message
        .split('\n')
        .slice(0, 20)
        .map((l) => `          ${l}`)
        .join('\n')}`
    );
  }
}

/** Polls the rendered text instead of guessing a fixed sleep. */
async function waitForText(page, re, timeout = 12000) {
  const started = Date.now();
  let body = '';
  while (Date.now() - started < timeout) {
    body = await page.locator('body').innerText().catch(() => '');
    if (re.test(body)) return true;
    await page.waitForTimeout(250);
  }
  throw new Error(
    `text ${re} never appeared; page shows: ${JSON.stringify(
      body.slice(0, 160)
    )}`
  );
}

/** Fails if a toast/feedback appears with an error tone. */
async function noErrorToast(page, label) {
  const bad = await page
    .locator('[data-sonner-toast][data-type="error"], [data-sonner-toast]')
    .filter({ hasText: /error|failed|invalid|unexpected|error|خطأ|فشل/i })
    .count();
  if (bad > 0) {
    const text = await page
      .locator('[data-sonner-toast]')
      .first()
      .innerText();
    throw new Error(`${label}: error toast — ${text.replace(/\n/g, ' ')}`);
  }
}

async function enterDemo(page, locale, role) {
  await page.goto(`${BASE}/${locale}/login`, { waitUntil: 'networkidle' });
  const name =
    role === 'manager'
      ? /Manager workspace|Manager Demo|مساحة المدير/
      : /Employee workspace|Employee Demo|مساحة الموظف/;
  await page.getByRole('button', { name }).click();
  await page.waitForTimeout(800);
}

/**
 * The shells render navigation twice (desktop sidebar + mobile bar).
 * `getByRole` + exact name + .first() reliably picks a real,
 * user-visible control without the fragile 'visible=true' chain.
 */
function visibleLink(page, name) {
  return page.getByRole('link', { name, exact: true }).first();
}

async function employeeFlow(browser) {
  // Own context: the demo store lives in localStorage, so the
  // employee and manager flows must not share one.
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await enterDemo(page, 'en', 'employee');

  await check('employee: check in', async () => {
    await page.goto(`${BASE}/en/home`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^Check in$/i }).click();
    await page
      .getByRole('button', { name: /^Check out$/i })
      .waitFor({ timeout: 8000 });

    // F2 scored that check-in in this browser (spec §0.1.5). A normal
    // arrival at the branch is logged and stays out of the queue — the
    // manager's review list is only for numbers that do not add up.
    const scored = await page.evaluate(() => {
      const state = JSON.parse(
        globalThis.localStorage.getItem('attendai.demo.v1') ?? 'null'
      );
      const audits = (state?.ai_audit_log ?? []).filter(
        (row) => row.feature_code === 'F2'
      );
      // The demo ships an example F2 flag for this same employee, so the
      // finding this check-in made is the one naming its own log.
      const mine = (state?.attendance ?? []).filter(
        (row) => row.employee_id === state?.profile?.id
      );
      const newest = mine.reduce(
        (best, row) => (best && best.work_date >= row.work_date ? best : row),
        null
      );
      return {
        logged: audits.length,
        latest: audits[0]?.output_summary ?? '',
        logId: newest?.id ?? '',
        queued: (state?.ai_flags ?? []).filter(
          (flag) =>
            (flag.evidence_json?.attendance_log_id ?? '') === newest?.id
        ).length,
      };
    });
    if (scored.logged === 0) {
      throw new Error('the check-in was not scored for location risk');
    }
    if (!/low/.test(scored.latest)) {
      throw new Error(`a normal check-in scored: ${scored.latest}`);
    }
    if (!scored.logId) {
      throw new Error(`today's check-in not found in the local store`);
    }
    if (scored.queued > 0) {
      throw new Error('a normal check-in queued a review flag');
    }
  });

  await check('employee: start break', async () => {
    await page.getByRole('button', { name: /start break/i }).click();
    await page.getByRole('button', { name: /end break/i }).waitFor({ timeout: 8000 });
  });

  await check('employee: end break', async () => {
    await page.getByRole('button', { name: /end break/i }).click();
    await page
      .getByRole('button', { name: /start break/i })
      .waitFor({ timeout: 8000 });
  });

  await check('employee: check out', async () => {
    await page.getByRole('button', { name: /^Check out$/i }).click();
    await page
      .locator('text=/Checked out|تم تسجيل الخروج/i')
      .first()
      .waitFor({ timeout: 8000 });
  });

  await check('employee: submit leave request', async () => {
    await page.goto(`${BASE}/en/me/leaves`, { waitUntil: 'networkidle' });
    await page.getByLabel(/start date|بداية/i).fill('2026-12-01');
    await page.getByLabel(/end date|النهاية/i).fill('2026-12-03');
    await page.getByRole('button', { name: /submit|request|إرسال/i }).first().click();
    await page.waitForTimeout(1200);
    await noErrorToast(page, 'leave submit');
  });

  await check('employee: leave appears in list', async () => {
    const body = await page.locator('body').innerText();
    if (!/2026|٢٠٢٦|12|١٢/.test(body)) {
      throw new Error('no dated entry rendered in the leave list');
    }
  });

  await check('employee: navigates every tab', async () => {
    for (const [name, expect] of [
      ['Attendance', /Attendance|سجل الحضور/i],
      ['Shifts', /shift|وردية/i],
      ['Profile', /profile|ملفي/i],
    ]) {
      const link = visibleLink(page, name);
      if ((await link.count()) === 0) {
        throw new Error(`nav link "${name}" not found`);
      }
      try {
        await link.click({ timeout: 8000 });
      } catch (err) {
        throw new Error(
          `nav link "${name}" on ${page
            .url()
            .replace('http://localhost:3000', '')}: ${err.message
            .split('\n')
            .slice(0, 18)
            .join('\n')}`
        );
      }
      // Client-side transition: wait for the route to settle before
      // touching the next control, or the new page is still
      // rendering and Playwright reports it as not actionable.
      await page.waitForLoadState('networkidle').catch(() => {});
      await waitForText(page, expect);
    }
  });

  await check('employee: opens their own payslip', async () => {
    // Navigate explicitly: the tab loop above waits for the word
    // "Profile", which the sidebar itself contains, so it can finish
    // before the profile screen has rendered.
    await page.goto(`${BASE}/en/me/profile`, { waitUntil: 'networkidle' });
    await waitForText(page, /payslip/i, 10000);
    const button = page
      .getByRole('button', { name: /payslip pdf/i })
      .first();
    if ((await button.count()) === 0) {
      throw new Error('payslip button missing on the employee profile');
    }
    await button.click();
    const dialog = page.getByRole('dialog', { name: /payslip/i });
    await dialog.waitFor({ timeout: 8000 });
    await waitForText(page, /قسيمة الراتب/, 8000);
    await page.getByRole('button', { name: /^close$/i }).first().click();
  });

  await check('employee: language switch to Arabic', async () => {
    await page.getByLabel('Language').click();
    await page.getByRole('button', { name: 'العربية', exact: true }).click();
    await page.waitForTimeout(900);
    const dir = await page.locator('html').getAttribute('dir');
    if (dir !== 'rtl') throw new Error(`dir=${dir}, expected rtl`);
  });

  await page.close();
  await ctx.close();
}

async function managerFlow(browser) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await enterDemo(page, 'en', 'manager');

  await check('manager: approve a pending leave', async () => {
    await page.goto(`${BASE}/en/dashboard`, { waitUntil: 'networkidle' });
    const approve = page.getByRole('button', { name: /^Approve$/ }).first();
    await approve.waitFor({ timeout: 8000 });
    const before = await page.getByRole('button', { name: /^Approve$/ }).count();
    await approve.click();
    await page.waitForTimeout(1200);
    const after = await page.getByRole('button', { name: /^Approve$/ }).count();
    if (after >= before) {
      throw new Error(`pending list did not shrink (${before} -> ${after})`);
    }
  });

  await check('manager: reject a pending leave', async () => {
    const reject = page.getByRole('button', { name: /^Reject$/ }).first();
    if ((await reject.count()) === 0) return; // none left to reject
    await reject.click();
    await page.waitForTimeout(1200);
    await noErrorToast(page, 'leave reject');
  });

  await check('manager: leave names and status filter', async () => {
    await page.goto(`${BASE}/en/leaves`, { waitUntil: 'networkidle' });
    const body = await page.locator('body').innerText();
    if (/\b[0-9a-f]{8}…/.test(body)) {
      throw new Error('leave list still shows truncated employee UUIDs');
    }
    const status = page.getByLabel(/^status$/i);
    await status.selectOption('approved');
    await page.waitForTimeout(400);
    if ((await page.locator('main li').count()) === 0) {
      throw new Error('approved leave filter rendered no rows');
    }
    await status.selectOption('pending');
    await page.waitForTimeout(400);
    await noErrorToast(page, 'leave status filter');
  });

  await check('manager: add a bill', async () => {
    await page.goto(`${BASE}/en/finance`, { waitUntil: 'networkidle' });
    await page
      .getByLabel(/^Title$|^العنوان$/i)
      .locator('visible=true')
      .first()
      .fill('Crawl Test Bill');
    await page
      .getByLabel(/^Amount$|^المبلغ$/i)
      .locator('visible=true')
      .first()
      .fill('1500');
    await page.getByRole('button', { name: /add bill/i }).first().click();
    await page.waitForTimeout(1200);
    const body = await page.locator('body').innerText();
    if (!body.includes('Crawl Test Bill')) {
      throw new Error('new bill did not appear in the list');
    }
  });

  await check('manager: pay a bill', async () => {
    const pay = page.getByRole('button', { name: /mark paid/i }).first();
    await pay.waitFor({ timeout: 8000 });
    await pay.click();
    await page.waitForTimeout(1200);
    await noErrorToast(page, 'pay bill');
  });

  await check('manager: search employees', async () => {
    await page.goto(`${BASE}/en/employees`, { waitUntil: 'networkidle' });
    const rows = await page.locator('li').count();
    await page
      .getByPlaceholder(/search|بحث/i)
      .first()
      .fill('zzzz-no-such-person');
    await page.waitForTimeout(700);
    const after = await page.locator('li').count();
    if (after >= rows) throw new Error(`search did not filter (${rows} -> ${after})`);
  });

  await check('manager: status filter tabs', async () => {
    await page
      .getByPlaceholder(/search|بحث/i)
      .first()
      .fill('');
    await page.waitForTimeout(400);
    for (const label of [/active|نشط/i, /inactive|غير نشط/i, /terminated|منتهية/i]) {
      const tab = page.getByRole('button', { name: label }).first();
      if ((await tab.count()) > 0) {
        await tab.click();
        await page.waitForTimeout(400);
      }
    }
  });

  await check('manager: employee department and sort filters', async () => {
    await page.goto(`${BASE}/en/employees`, { waitUntil: 'networkidle' });
    const profileButtons = page.getByRole('button', { name: /view profile/i });
    const before = await profileButtons.count();
    const department = page.getByLabel(/^department$/i);
    const options = await department
      .locator('option')
      .evaluateAll((opts) => opts.map((o) => o.value));
    if (options.length > 1) {
      await department.selectOption(options[1]);
      await page.waitForTimeout(400);
      const after = await profileButtons.count();
      if (after >= before) {
        throw new Error(
          `department filter did not narrow the list (${before} -> ${after})`
        );
      }
      await department.selectOption('all');
    }

    const firstRow = page.locator('main li').first();
    const firstBefore = await firstRow.innerText();
    await page.getByLabel(/^sort by$/i).selectOption('nameDesc');
    await page.waitForTimeout(400);
    const firstAfter = await page.locator('main li').first().innerText();
    if (firstBefore === firstAfter) {
      throw new Error('name sort did not change the first row');
    }
  });

  await check('manager: filters today’s attendance', async () => {
    await page.goto(`${BASE}/en/attendance`, { waitUntil: 'networkidle' });
    const rows = page.locator('main ul.divide-y > li');
    const before = await rows.count();
    if (before === 0) return;
    const search = page.getByPlaceholder(/search employees/i);
    await search.fill('zzzz-no-such-person');
    await page.waitForTimeout(400);
    if ((await rows.count()) !== 0) {
      throw new Error('attendance search did not clear the list');
    }
    await search.fill('');
    await page.getByLabel(/^status$/i).selectOption('present');
    await page.waitForTimeout(400);
    if ((await rows.count()) === 0) {
      throw new Error('present filter rendered no rows');
    }
  });

  await check('manager: add an employee', async () => {
    await page.goto(`${BASE}/en/employees`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /add employee/i }).first().click();

    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });
    await dialog.getByLabel(/full name/i).first().fill('Crawl New Hire');
    await dialog.getByLabel(/^email/i).first().fill('crawl.newhire@test.sa');
    await dialog.getByLabel(/department/i).first().fill('Logistics');
    await dialog.getByLabel(/position/i).first().fill('Driver');
    await dialog.getByRole('button', { name: /add employee/i }).first().click();

    await waitForText(page, /crawl new hire/i, 15000);
    await noErrorToast(page, 'add employee');
  });

  await check('manager: refuses a duplicate email', async () => {
    await page.getByRole('button', { name: /add employee/i }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });
    await dialog.getByLabel(/full name/i).first().fill('Someone Else');
    await dialog.getByLabel(/^email/i).first().fill('crawl.newhire@test.sa');
    await dialog.getByRole('button', { name: /add employee/i }).first().click();

    await waitForText(page, /already uses this email|email_taken/i, 10000);
    // The dialog must stay open — a silent close would look like success.
    if ((await dialog.count()) === 0) {
      throw new Error('dialog closed on a duplicate email');
    }
    await dialog.getByRole('button', { name: /^cancel$/i }).click();
  });

  await check('manager: opens an employee profile with their photo', async () => {
    await page.goto(`${BASE}/en/employees`, { waitUntil: 'networkidle' });
    await page
      .getByRole('button', { name: /view profile and access/i })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });
    await waitForText(page, /leave balance|رصيد الإجازات/i);
    // A manager must be able to set the photo from here.
    if ((await dialog.locator('input[type="file"]').count()) === 0) {
      throw new Error('no photo control on the employee profile');
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached', timeout: 5000 });
  });

  await check('manager: sets a photo on an employee', async () => {
    await page
      .getByRole('button', { name: /view profile and access/i })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });
    await dialog
      .locator('input[type="file"][accept="image/*"]')
      .first()
      .setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG_1PX });
    await waitForText(page, /profile photo updated|تم تحديث الصورة/i, 15000);
    await page.keyboard.press('Escape');
  });

  await check('manager: grants manager access from the profile', async () => {
    await page.goto(`${BASE}/en/employees`, { waitUntil: 'networkidle' });
    // Open the hire we just added.
    await page
      .getByText('Crawl New Hire')
      .first()
      .locator('xpath=ancestor::li')
      .getByRole('button', { name: /view profile and access/i })
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });
    await dialog.getByRole('button', { name: /edit employee/i }).click();

    const form = page.getByRole('dialog').last();
    await form.waitFor({ timeout: 8000 });
    await form.getByLabel(/^role/i).selectOption('manager');
    await form.getByRole('button', { name: /^save$/i }).click();

    await waitForText(page, /employee updated|تم تحديث الموظف/i, 15000);
    await waitForText(page, /crawl new hire/i);
  });

  await check('manager: revokes the access again', async () => {
    await page.goto(`${BASE}/en/employees`, { waitUntil: 'networkidle' });
    await page
      .getByText('Crawl New Hire')
      .first()
      .locator('xpath=ancestor::li')
      .getByRole('button', { name: /view profile and access/i })
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });
    await dialog.getByRole('button', { name: /edit employee/i }).click();

    const form = page.getByRole('dialog').last();
    await form.waitFor({ timeout: 8000 });
    await form.getByLabel(/^role/i).selectOption('employee');
    await form.getByRole('button', { name: /^save$/i }).click();
    await waitForText(page, /employee updated|تم تحديث الموظف/i, 15000);
    await page.keyboard.press('Escape');
  });

  await check('manager: add a branch from settings', async () => {
    await page.goto(`${BASE}/en/settings`, { waitUntil: 'networkidle' });
    // The branch form (and its Leaflet map) lazy-mounts behind the
    // "Add branch" toggle; open it before filling.
    await page.getByRole('button', { name: /add branch|إضافة فرع/i }).first().click();
    await page
      .getByLabel(/branch|فرع/i)
      .first()
      .fill('Crawl Branch');
    // Click the map to move the pin (tiles may be offline; the
    // click handler must still fire).
    const map = page.locator('.leaflet-container').first();
    if ((await map.count()) > 0) {
      await map.click({ position: { x: 80, y: 60 } });
      await page.waitForTimeout(300);
    }
    await page.getByRole('button', { name: /add branch|إضافة فرع/i }).first().click();
    await page.waitForTimeout(1500);
    const body = await page.locator('body').innerText();
    if (!body.includes('Crawl Branch')) {
      throw new Error('new branch did not appear in the list');
    }
  });

  await check('manager: reviews an AI flag and toggles a feature', async () => {
    await page.goto(`${BASE}/en/ai`, { waitUntil: 'networkidle' });
    // F2 findings land here with the numbers that produced them, so the
    // review does not need the attendance screen opened.
    await waitForText(page, /same coordinates were used/i, 10000);
    const row = page
      .getByRole('listitem')
      .filter({ hasText: 'Anomaly detection' });
    await row.getByRole('button', { name: /anomaly detection: on/i }).click();
    await page.waitForTimeout(500);
    const off = page
      .getByRole('listitem')
      .filter({ hasText: 'Anomaly detection' });
    await off.getByRole('button', { name: /anomaly detection: off/i }).click();
    await page.waitForTimeout(500);

    await page
      .getByRole('button', { name: /dismiss f2|dismiss f4/i })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });
    await dialog.getByLabel(/note/i).fill('Crawl review note');
    await dialog.getByRole('button', { name: /^save$/i }).click();
    await waitForText(page, /flag updated|تم تحديث التنبيه/i, 15000);
  });

  await check('manager: adds a contract', async () => {
    await page.goto(`${BASE}/en/contracts`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /add contract/i }).first().click();

    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });
    // Index 1, not the first option: option 0 is the "Choose an
    // employee…" placeholder, whose label is longer than any
    // real name — matching on label length picks the placeholder
    // and the save silently fails validation.
    const select = dialog.getByLabel(/employee/i).first();
    const optionCount = await select.locator('option').count();
    if (optionCount < 2) throw new Error('no employees offered in the contract form');
    await select.selectOption({ index: 1 });
    await dialog.getByLabel(/^start/i).first().fill('2026-01-15');
    await dialog.getByLabel(/^end/i).first().fill('2027-01-14');
    await dialog.getByRole('button', { name: /add contract/i }).first().click();

    await waitForText(page, /contract added|تمت إضافة العقد/i, 15000);
    await noErrorToast(page, 'add contract');
  });

  await check('manager: extracts terms from a contract text, then saves on confirm', async () => {
    await page.goto(`${BASE}/en/contracts`, { waitUntil: 'networkidle' });
    await page
      .getByRole('button', { name: /extract contract terms/i })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });

    await dialog.getByLabel(/employee/i).first().selectOption({ index: 1 });
    await dialog
      .getByLabel(/contract text/i)
      .first()
      .fill(
        [
          'This fixed-term employment agreement is made between the Company and the Employee.',
          'Start Date: 05/01/2026',
          'End Date: 04/01/2027',
          'Probation Period: 90 days',
          'Notice Period: 30 days',
          'Monthly Salary: 8,500 SAR',
          'Working hours per week: 40',
          'The contract may be renewed by mutual written agreement of both parties.',
        ].join('\n')
      );

    await dialog.getByRole('button', { name: /^extract$/i }).click();
    await waitForText(page, /computed on this device/i, 12000);

    // The review screen arrives prefilled from the document, in the
    // order the contract wrote them: 05/01/2026 is 5 January.
    const valueOf = async (re) => dialog.getByLabel(re).first().inputValue();
    if ((await valueOf(/^start/i)) !== '2026-01-05') {
      throw new Error(`start date read as ${await valueOf(/^start/i)}`);
    }
    if ((await valueOf(/^end/i)) !== '2027-01-04') {
      throw new Error(`end date read as ${await valueOf(/^end/i)}`);
    }
    if ((await valueOf(/probation/i)) !== '90') {
      throw new Error('probation was not converted to days');
    }
    if ((await valueOf(/notice/i)) !== '30') {
      throw new Error('notice period not read');
    }
    if ((await valueOf(/salary/i)) !== '8500') {
      throw new Error('salary not read for the owner persona');
    }

    // Every value shows the sentence it came from, so the review does
    // not need the contract reopened.
    const quoted = await dialog.getByText(/from the document/i).count();
    if (quoted < 4) throw new Error(`only ${quoted} fields show their quote`);

    // HR corrects one value; the extraction is a draft, not a decision.
    await dialog.getByLabel(/^end/i).first().fill('2027-01-31');
    await dialog.getByRole('button', { name: /confirm and save/i }).click();
    await waitForText(page, /contract added|تمت إضافة العقد/i, 15000);
    await noErrorToast(page, 'extract and confirm');

    // §0.1.5: Local Mode logs the AI call it just made, in this browser.
    await page.goto(`${BASE}/en/ai`, { waitUntil: 'networkidle' });
    await waitForText(page, /F4 rules/, 10000);
  });

  await check('manager: refuses a fixed contract with no end date', async () => {
    await page.goto(`${BASE}/en/contracts`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /add contract/i }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });
    const options = await dialog.locator('option').count();
    if (options < 2) throw new Error('no employees offered in the contract form');
    await dialog.getByLabel(/employee/i).first().selectOption({ index: 1 });
    await dialog.getByLabel(/^start/i).first().fill('2026-01-15');
    await dialog.getByRole('button', { name: /add contract/i }).first().click();

    await waitForText(page, /needs an end date|يتطلب تاريخ نهاية/i, 10000);
    // Still open — a silent close would look like a save.
    if ((await dialog.count()) === 0) {
      throw new Error('dialog closed on an invalid contract');
    }
    await dialog.getByRole('button', { name: /^cancel$/i }).click();
  });

  await check('manager: indefinite contract clears the end date', async () => {
    await page.goto(`${BASE}/en/contracts`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /add contract/i }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });

    await dialog.getByRole('button', { name: /indefinite/i }).first().click();
    const end = dialog.getByLabel(/^end/i).first();
    if (!(await end.isDisabled())) {
      throw new Error('end date is still editable on an indefinite contract');
    }
    await dialog.getByRole('button', { name: /^cancel$/i }).click();
  });

  await check('manager: clamps probation to the Saudi 90-180 window', async () => {
    await page.goto(`${BASE}/en/contracts`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /add contract/i }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });

    await dialog.getByLabel(/probation/i).first().fill('365');
    await page.waitForTimeout(400);
    await waitForText(page, /90.*180|180/i, 8000);
    await noErrorToast(page, 'probation clamp');
    await dialog.getByRole('button', { name: /^cancel$/i }).click();
  });

  await check('manager: edits an existing contract', async () => {
    await page.goto(`${BASE}/en/contracts`, { waitUntil: 'networkidle' });
    await page
      .getByRole('button', { name: /^edit contract$/i })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ timeout: 8000 });
    await dialog.getByRole('button', { name: /^terminated$/i }).count();
    await dialog.getByLabel(/^status/i).first().selectOption('terminated');
    await dialog.getByRole('button', { name: /^save$/i }).click();
    await waitForText(page, /contract updated|تم تحديث العقد/i, 15000);
  });

  await check('manager: filters and sorts payroll', async () => {
    await page.goto(`${BASE}/en/payroll`, { waitUntil: 'networkidle' });
    const rows = page.locator('tbody tr');
    const before = await rows.count();
    if (before < 2) throw new Error(`payroll rendered ${before} rows`);

    const search = page.getByPlaceholder(/search employees/i);
    await search.fill('zzzz-no-such-person');
    await page.waitForTimeout(400);
    if ((await rows.count()) !== 0) {
      throw new Error('payroll search did not clear the table');
    }
    await search.fill('');

    await page.getByLabel(/^status$/i).selectOption('paid');
    await page.waitForTimeout(400);
    const paidRows = await rows.count();
    await page.getByLabel(/^status$/i).selectOption('none');
    await page.waitForTimeout(400);
    const notGeneratedRows = await rows.count();
    if (paidRows === before && notGeneratedRows === before) {
      throw new Error('status filter did not change the payroll table');
    }
    await page.getByLabel(/^status$/i).selectOption('all');

    await page.getByLabel(/^sort by$/i).selectOption('netDesc');
    await page.waitForTimeout(400);
    const nets = await page
      .locator('tbody tr td:nth-child(7)')
      .allInnerTexts();
    const values = nets.map((text) => Number(text.replace(/[^\d.]/g, '')));
    if (values.length > 1 && values[0] < values[1]) {
      throw new Error('net sort is not descending');
    }
  });

  await check('manager: generates a payroll draft', async () => {
    await page.goto(`${BASE}/en/payroll`, { waitUntil: 'networkidle' });
    await page
      .getByRole('button', { name: /(re)?generate draft/i })
      .first()
      .click();
    await waitForText(page, /draft saved|تم حفظ المسودة/i, 15000);
    await noErrorToast(page, 'generate payroll');
  });

  await check('manager: approves and pays the run', async () => {
    await page
      .getByRole('button', { name: /approve drafts/i })
      .first()
      .click();
    await waitForText(page, /approved\.|تم الاعتماد/i, 15000);
    await noErrorToast(page, 'approve payroll');

    await page
      .getByRole('button', { name: /mark approved as paid/i })
      .first()
      .click();
    await waitForText(page, /marked as paid|تم التعليم كمدفوع/i, 15000);
    await noErrorToast(page, 'pay payroll');
  });

  await check('manager: opens a bilingual payslip', async () => {
    await page
      .getByRole('button', { name: /^payslip$/i })
      .first()
      .click();
    const dialog = page.getByRole('dialog', { name: /payslip/i });
    await dialog.waitFor({ timeout: 8000 });
    // Both languages must be on the document, not just the UI locale.
    await waitForText(page, /قسيمة الراتب/, 8000);
    await waitForText(page, /Net pay|صافي الراتب/i, 8000);
    await page.getByRole('button', { name: /^close$/i }).first().click();
    await dialog.waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
  });

  await check('manager: exports payroll to CSV', async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 10000 }),
      page
        .getByRole('button', { name: /export to excel/i })
        .first()
        .click(),
    ]);
    if (!download.suggestedFilename().endsWith('.csv')) {
      throw new Error(
        `expected a .csv download, got ${download.suggestedFilename()}`
      );
    }
  });

  await check('manager: the finance ledger books the run just paid', async () => {
    // A salary is booked in the month it was earned and paid in the month
    // the cash left, so the run this crawl just generated spans two
    // months of the ledger and each one is read separately.
    await page.goto(`${BASE}/en/payroll`, { waitUntil: 'networkidle' });
    const salaryMonth = (
      await page.locator('input[type="month"]').first().inputValue()
    ).slice(0, 7);
    const cashMonth = await page.evaluate(() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    });

    const openMonth = async (value) => {
      await page.selectOption('#ledger-month', value);
      await page.waitForSelector(`#finance-ledger[data-month="${value}"]`, {
        timeout: 8000,
      });
    };

    await page.goto(`${BASE}/en/finance`, { waitUntil: 'networkidle' });
    await page.locator('#finance-ledger').waitFor({ timeout: 8000 });
    await openMonth(salaryMonth);

    const accruals = await page
      .locator('[data-entry="payroll_accrual"]')
      .count();
    if (accruals < 2) {
      throw new Error(
        `ledger booked ${accruals} accruals for ${salaryMonth}`
      );
    }

    // Double-entry: the trial balance must close on itself.
    const [debit, credit] = await Promise.all([
      page.locator('[data-total="debit"]').innerText(),
      page.locator('[data-total="credit"]').innerText(),
    ]);
    if (debit !== credit) {
      throw new Error(`trial balance does not close: ${debit} vs ${credit}`);
    }
    const balance = await page.locator('#ledger-balance').innerText();
    if (!/agree/i.test(balance)) {
      throw new Error(`ledger reports an unbalanced month: ${balance}`);
    }
    const tiles = await Promise.all(
      ['#ledger-accrued', '#ledger-paid', '#ledger-owed'].map((id) =>
        page.locator(id).innerText()
      )
    );
    if (tiles.some((text) => !text.trim())) {
      throw new Error('a ledger total rendered empty');
    }

    // The cash side: paying today moves money today, and approving never
    // looks like paying.
    await openMonth(cashMonth);
    const payments = await page
      .locator('[data-entry="payroll_payment"]')
      .count();
    if (payments < 1) {
      throw new Error(`no payment entry in ${cashMonth}`);
    }
    const cashBalance = await page.locator('#ledger-balance').innerText();
    if (!/agree/i.test(cashBalance)) {
      throw new Error(`payment month is unbalanced: ${cashBalance}`);
    }

    await page.goto(`${BASE}/ar/finance`, { waitUntil: 'networkidle' });
    await page.locator('#ledger-entries').waitFor({ timeout: 8000 });
    await openMonth(salaryMonth);
    await waitForText(page, /دفتر الرواتب/);
    await waitForText(page, /المدين والدائن متطابقان/);
    // Arabic account names, not the English fallback.
    await waitForText(page, /مصروف الراتب الأساسي/);
  });

  await check('manager: switches every report', async () => {
    await page.goto(`${BASE}/en/reports`, { waitUntil: 'networkidle' });
    for (const name of [
      /daily attendance/i,
      /monthly attendance/i,
      /lateness/i,
      /leave summary/i,
      /overtime/i,
      /contract expiry/i,
      /payroll summary/i,
    ]) {
      await page.getByRole('button', { name }).first().click();
      await page.waitForTimeout(300);
      await noErrorToast(page, `report ${name}`);
    }
    const rows = await page.locator('#report-print tbody tr').count();
    if (rows === 0) throw new Error('payroll report rendered no rows');
  });

  await check(
    'manager: F3 summary lives on the AI screen, never inside a report',
    async () => {
      // Owner decision: a report prints numbers and nothing else, so an
      // AI sentence can never reach an employee or the labour office.
      await page.goto(`${BASE}/en/reports`, { waitUntil: 'networkidle' });
      const reportRows = page.locator('#report-print tbody tr');
      await reportRows.first().waitFor({ timeout: 8000 });
      if ((await page.locator('#report-summary').count()) > 0) {
        throw new Error('the report screen still shows an AI summary card');
      }
      const names = (
        await reportRows.locator('td:first-child').allInnerTexts()
      ).map((n) => n.trim());

      await page.goto(`${BASE}/en/ai`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: /^write summary$/i }).click();
      await waitForText(page, /Computed on this device/);
      const en = (await page.locator('#report-summary').innerText()).replace(
        /\s+/g,
        ' '
      );
      const bullets = await page.locator('#report-summary li').count();
      if (bullets < 3) throw new Error(`F3 summary showed only ${bullets} bullets`);
      // Spec F3: the narrative talks about the period, never about a person.
      for (const name of names) {
        if (name.length > 3 && en.includes(name)) {
          throw new Error(`F3 summary named an employee: ${name}`);
        }
      }
      const enIndent = await page
        .locator('#report-summary ul')
        .first()
        .evaluate((el) => globalThis.getComputedStyle(el).paddingLeft);
      await page.getByRole('button', { name: /rewrite summary/i }).click();
      await waitForText(page, /Computed on this device/);
      await noErrorToast(page, 'F3 rewrite');

      await page.goto(`${BASE}/ar/ai`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: /اكتب الملخص/ }).click();
      await waitForText(page, /حُسب على هذا الجهاز/);
      const arIndent = await page
        .locator('#report-summary ul')
        .first()
        .evaluate((el) => globalThis.getComputedStyle(el).paddingRight);
      if (enIndent === '0px' || arIndent === '0px') {
        throw new Error(
          `F3 summary is not direction-aware (en padding-left ${enIndent}, ar padding-right ${arIndent})`
        );
      }

      // Spec §0.1.5: every AI call is logged, including a local one.
      await waitForText(page, /F3/);
    }
  );

  await check('manager: filters and sorts a report', async () => {
    await page.goto(`${BASE}/en/reports`, { waitUntil: 'networkidle' });
    const rows = page.locator('#report-print tbody tr');
    const before = await rows.count();
    const employee = page.getByLabel(/^employee$/i);
    const options = await employee
      .locator('option')
      .evaluateAll((opts) => opts.map((o) => o.value));
    if (options.length < 2) throw new Error('no employee options in reports');
    await employee.selectOption(options[1]);
    await page.waitForTimeout(400);
    const after = await rows.count();
    if (after >= before) {
      throw new Error(`employee filter did not narrow the report (${before} -> ${after})`);
    }

    await employee.selectOption('all');
    const header = page.getByRole('button', { name: /^present$/i }).first();
    await header.click();
    await page.waitForTimeout(300);
    const ascending = await rows.first().innerText();
    await header.click();
    await page.waitForTimeout(300);
    const descending = await rows.first().innerText();
    if (ascending === descending) {
      throw new Error('column sort did not change the first row');
    }
  });

  await check('manager: exports a report to CSV', async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 10000 }),
      page
        .getByRole('button', { name: /export to excel/i })
        .first()
        .click(),
    ]);
    if (!download.suggestedFilename().endsWith('.csv')) {
      throw new Error('report export did not produce a CSV file');
    }
  });

  await check('manager: navigates every sidebar item', async () => {
    for (const [name, expect] of [
      ['Dashboard', /Present now|الحاضرون الآن/i],
      ['Employees', /Employee|الموظف/i],
      ['Contracts', /Fixed|محدد|متعاقد/i],
      ['Settings', /branch|فرع/i],
    ]) {
      const link = visibleLink(page, name);
      if ((await link.count()) === 0) {
        throw new Error(`sidebar link "${name}" not found`);
      }
      await link.click({ timeout: 15000 });
      await page.waitForLoadState('networkidle').catch(() => {});
      await waitForText(page, expect);
    }
  });

  await check('manager: backs up and restores local data', async () => {
    await page.goto(`${BASE}/en/settings`, { waitUntil: 'networkidle' });
    await waitForText(page, /Local data|البيانات المحلية/i);

    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 10000 }),
      page
        .getByRole('button', { name: /Download backup|تنزيل نسخة احتياطية/i })
        .click(),
    ]);
    const file = await download.path();
    if (!file) throw new Error('backup download had no path');

    const backup = JSON.parse(readFileSync(file, 'utf8'));
    if (backup.app !== 'attendai' || backup.kind !== 'local-backup') {
      throw new Error('backup envelope is missing');
    }
    if (
      !Array.isArray(backup.state?.employees) ||
      !Array.isArray(backup.state?.payslips)
    ) {
      throw new Error('backup state is missing tables');
    }
    const expected = backup.state.company.name;

    // Break the saved copy, then restore the downloaded file. If the
    // import is a no-op the marker survives and this check fails.
    await page.evaluate(() => {
      const key = 'attendai.demo.v1';
      const state = JSON.parse(globalThis.localStorage.getItem(key) ?? '{}');
      state.company = { ...state.company, name: 'BROKEN' };
      globalThis.localStorage.setItem(key, JSON.stringify(state));
    });

    await page
      .getByLabel(/^Restore backup$/i)
      .setInputFiles(file);
    await page.waitForTimeout(2500);

    const current = await page.evaluate(() =>
      JSON.parse(globalThis.localStorage.getItem('attendai.demo.v1') ?? 'null')
    );
    if (!current || current.company.name === 'BROKEN') {
      throw new Error('restore did not replace the local database');
    }
    if (current.company.name !== expected) {
      throw new Error('restored company does not match the backup');
    }
    if (current.employees.length !== backup.state.employees.length) {
      throw new Error('restored employee count does not match the backup');
    }
  });

  await check('manager: logout returns to login', async () => {
    await page.getByRole('button', { name: 'Log out' }).first().click();
    try {
      // Wait for the redirect instead of guessing how long it takes:
      // a dev server still compiling a route can pass a fixed sleep
      // on one run and fail it on the next.
      await page.waitForURL(/login/, { timeout: 15000 });
    } catch {
      throw new Error(`expected to land on login, got ${page.url()}`);
    }
  });

  await page.close();
  await ctx.close();
}

// ---------------------------------------------------------------------------
// Demo Mode controls (banner) + profile media
// ---------------------------------------------------------------------------

async function demoControlsFlow(browser) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await enterDemo(page, 'en', 'employee');

  await check('demo: banner switches to manager view', async () => {
    // Check in first: switching workspace must not wipe the log.
    await page.goto(`${BASE}/en/home`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^check in$/i }).first().click();
    await page
      .getByRole('button', { name: /^check out$/i })
      .first()
      .waitFor({ timeout: 8000 });

    await page
      .getByRole('button', { name: /manager view/i })
      .first()
      .click();
    await page.waitForTimeout(1500);
    await waitForText(page, /present now|الحاضرون الآن/i);
  });

  await check('demo: banner switches back to employee view', async () => {
    await page
      .getByRole('button', { name: /employee view/i })
      .first()
      .click();
    await page.waitForTimeout(1500);
    // The check-in made before the switch still exists.
    await page
      .getByRole('button', { name: /^check out$/i })
      .first()
      .waitFor({ timeout: 10000 });
  });

  await check('demo: reset restores the seed', async () => {
    // The employee is checked in; reset must remove that log.
    await page
      .getByRole('button', { name: /^reset$/i })
      .first()
      .click();
    await page.waitForTimeout(2000);
    await page
      .getByRole('button', { name: /^check in$/i })
      .first()
      .waitFor({ timeout: 10000 });
  });

  await check('demo: exit keeps the local database', async () => {
    await page.getByRole('button', { name: /^check in$/i }).first().click();
    await page
      .getByRole('button', { name: /^check out$/i })
      .first()
      .waitFor({ timeout: 8000 });

    await page
      .getByRole('button', { name: /exit local mode/i })
      .first()
      .click();
    await page.waitForTimeout(1500);
    await page.goto(`${BASE}/en/login`, { waitUntil: 'networkidle' });
    await page
      .getByRole('button', { name: /Employee workspace/i })
      .click();
    await page.waitForTimeout(1200);

    // Exiting is not deleting: the check-in made before exit is still there.
    await page
      .getByRole('button', { name: /^check out$/i })
      .first()
      .waitFor({ timeout: 10000 });
  });

  await check('employee: uploads a profile photo', async () => {
    await page.goto(`${BASE}/en/me/profile`, { waitUntil: 'networkidle' });

    const before = await page.locator('img[data-avatar]').count();
    await page
      .locator('input[type="file"][accept="image/*"]')
      .first()
      .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG_1PX });

    await waitForText(page, /profile photo updated|تم تحديث الصورة/i, 15000);
    const after = await page.locator('img[data-avatar]').count();
    if (after <= before) {
      throw new Error(`photo did not render (${before} -> ${after})`);
    }
    await noErrorToast(page, 'upload avatar');
  });

  await check('employee: removes the profile photo', async () => {
    await page
      .getByRole('button', { name: /remove photo/i })
      .first()
      .click();
    await waitForText(page, /profile photo removed|تم إزالة الصورة/i, 15000);
    const images = await page.locator('img[data-avatar]').count();
    if (images > 0) throw new Error('photo still rendered after removal');
  });

  await page.close();
  await ctx.close();
}

async function logoFlow(browser) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await enterDemo(page, 'en', 'manager');

  await check('manager: uploads a company logo', async () => {
    await page.goto(`${BASE}/en/settings`, { waitUntil: 'networkidle' });
    const before = await page.locator('img[data-avatar]').count();
    await page
      .locator('input[type="file"][accept="image/*"]')
      .first()
      .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG_1PX });

    await waitForText(page, /company logo updated|تم تحديث شعار/i, 15000);
    const after = await page.locator('img[data-avatar]').count();
    if (after <= before) {
      throw new Error(`logo did not render (${before} -> ${after})`);
    }
    await noErrorToast(page, 'upload logo');
  });

  await check('manager: the logo shows on the dashboard', async () => {
    await page.goto(`${BASE}/en/dashboard`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const logos = await page.locator('img[data-avatar]').count();
    if (logos === 0) throw new Error('logo missing from the dashboard header');
  });

  await check('manager: removes the company logo', async () => {
    await page.goto(`${BASE}/en/settings`, { waitUntil: 'networkidle' });
    await page
      .getByRole('button', { name: /remove logo/i })
      .first()
      .click();
    await waitForText(page, /company logo removed|تم إزالة شعار/i, 15000);
  });

  await page.close();
  await ctx.close();
}

/** A 1×1 transparent PNG — small enough to inline in this script. */
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

async function main() {
  const browser = await chromium.launch();
  console.log('EMPLOYEE');
  await employeeFlow(browser);
  console.log('\nMANAGER');
  await managerFlow(browser);
  console.log('\nDEMO CONTROLS & MEDIA');
  await demoControlsFlow(browser);
  await logoFlow(browser);
  await browser.close();

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\n${results.length - failed.length}/${results.length} interactions OK` +
      (failed.length ? `, ${failed.length} failed` : '')
  );
  process.exit(failed.length ? 1 : 0);
}

main();