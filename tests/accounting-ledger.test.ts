import { beforeEach, describe, expect, it } from 'vitest';
import {
  ACCOUNT,
  DEFAULT_ACCOUNT_CODES,
  buildChartOfAccounts,
  cashOut,
  entryTotals,
  hasAccountFor,
  owed,
  payrollAccrual,
  payrollPayment,
  salaryCost,
  trialBalance,
  trialBalanceTotals,
  type JournalEntry,
  type PayslipLines,
} from '@/lib/accounting/ledger';
import { monthEndOf } from '@/lib/payroll/calculate';
import {
  demoApprovePayroll,
  demoGeneratePayroll,
  demoPayPayroll,
  demoSetPayslipStatus,
  enterDemo,
  exitDemo,
  getDemoState,
} from '@/lib/demo/store';
import { toDateInputValue, todayInZone } from '@/lib/dates';

const accounts = buildChartOfAccounts((code) => `acc-${code}`);

function payslip(over: Partial<PayslipLines> = {}): PayslipLines {
  return {
    id: 'pay-1',
    company_id: 'co-1',
    period_month: '2026-10-01',
    base: 6000,
    allowances: 2000,
    overtime: 400,
    deductions: 300,
    gosi_employee: 731.25,
    net: 7368.75,
    ...over,
  };
}

function credit(entry: JournalEntry, code: string): number {
  return entry.lines.find((l) => l.account_code === code)?.credit ?? 0;
}

function debit(entry: JournalEntry, code: string): number {
  return entry.lines.find((l) => l.account_code === code)?.debit ?? 0;
}

const PERIOD = `${todayInZone().slice(0, 7)}-01`;

beforeEach(() => {
  exitDemo();
});

describe('chart of accounts', () => {
  it('names every account in both languages', () => {
    expect(accounts).toHaveLength(DEFAULT_ACCOUNT_CODES.length);
    for (const account of accounts) {
      expect(account.name_en.length).toBeGreaterThan(2);
      expect(account.name_ar.length).toBeGreaterThan(2);
      expect(['asset', 'liability', 'expense']).toContain(account.kind);
    }
  });

  it('reports a chart that is missing an account', () => {
    expect(hasAccountFor(accounts)).toBe(true);
    expect(hasAccountFor(accounts.slice(1))).toBe(false);
  });
});

describe('payroll accrual', () => {
  it('books the cost and what is owed, and balances', () => {
    const entry = payrollAccrual(payslip(), {
      id: 'e-1',
      employeeName: 'Nabeel Ali',
      occurredOn: '2026-10-31',
    });

    expect(debit(entry, ACCOUNT.BASIC_SALARY)).toBe(6000);
    expect(debit(entry, ACCOUNT.ALLOWANCES)).toBe(2000);
    expect(debit(entry, ACCOUNT.OVERTIME)).toBe(400);
    expect(credit(entry, ACCOUNT.GOSI_PAYABLE)).toBe(731.25);
    expect(credit(entry, ACCOUNT.SALARIES_PAYABLE)).toBe(7368.75);
    expect(entryTotals(entry)).toEqual({
      debit: 8400,
      credit: 8400,
      balanced: true,
    });
  });

  it('reverses unpaid absence against the expense instead of owing it', () => {
    const entry = payrollAccrual(payslip(), {
      id: 'e-1',
      employeeName: 'Nabeel Ali',
      occurredOn: '2026-10-31',
    });
    // A day nobody worked is not money owed to somebody.
    expect(credit(entry, ACCOUNT.ABSENCE_REVERSAL)).toBe(300);
    const booked: string[] = [
      ACCOUNT.BASIC_SALARY,
      ACCOUNT.ALLOWANCES,
      ACCOUNT.OVERTIME,
      ACCOUNT.ABSENCE_REVERSAL,
      ACCOUNT.GOSI_PAYABLE,
      ACCOUNT.SALARIES_PAYABLE,
    ];
    expect(
      entry.lines.some(
        (l) =>
          (l.debit > 0 || l.credit > 0) && !booked.includes(l.account_code)
      )
    ).toBe(false);
    expect(entryTotals(entry).balanced).toBe(true);
  });

  it('drops lines that carry no money', () => {
    const entry = payrollAccrual(
      payslip({ overtime: 0, deductions: 0 }),
      { id: 'e-2', employeeName: 'Sara', occurredOn: '2026-10-31' }
    );
    expect(
      entry.lines.some((l) => l.account_code === ACCOUNT.OVERTIME)
    ).toBe(false);
    expect(
      entry.lines.some((l) => l.account_code === ACCOUNT.ABSENCE_REVERSAL)
    ).toBe(false);
  });

  it('treats a payslip column that was never written as zero', () => {
    // base 6000 less the 731.25 GOSI share: the run never wrote the
    // other columns, so the ledger reads them as nothing.
    const entry = payrollAccrual(
      payslip({ allowances: null, overtime: null, deductions: null, net: 5268.75 }),
      { id: 'e-3', employeeName: 'Sara', occurredOn: '2026-10-31' }
    );
    expect(debit(entry, ACCOUNT.BASIC_SALARY)).toBe(6000);
    expect(entry.lines).toHaveLength(3);
    expect(entryTotals(entry)).toEqual({
      debit: 6000,
      credit: 6000,
      balanced: true,
    });
  });

  it('fails to balance when the payslip itself does not add up', () => {
    const entry = payrollAccrual(payslip({ net: 9999 }), {
      id: 'e-4',
      employeeName: 'Sara',
      occurredOn: '2026-10-31',
    });
    // The ledger does not silently fix a wrong payslip; it shows the break.
    expect(entryTotals(entry).balanced).toBe(false);
  });
});

describe('payroll payment', () => {
  it('moves cash out of the bank against what was owed', () => {
    const entry = payrollPayment(payslip(), {
      id: 'e-5',
      employeeName: 'Nabeel Ali',
      occurredOn: '2026-11-02',
    });
    expect(debit(entry, ACCOUNT.SALARIES_PAYABLE)).toBe(7368.75);
    expect(credit(entry, ACCOUNT.BANK)).toBe(7368.75);
    expect(entryTotals(entry).balanced).toBe(true);
  });
});

describe('trial balance', () => {
  const entries = [
    payrollAccrual(payslip(), {
      id: 'a',
      employeeName: 'Nabeel Ali',
      occurredOn: '2026-10-31',
    }),
    payrollPayment(payslip(), {
      id: 'b',
      employeeName: 'Nabeel Ali',
      occurredOn: '2026-11-02',
    }),
  ];

  it('sums per account and leaves an empty month empty', () => {
    const october = trialBalance(entries, accounts, {
      from: '2026-10-01',
      to: '2026-10-31',
    });
    // Trial balances are read down the chart of accounts, and the bank
    // account is absent because no cash moved in October.
    expect(october.map((row) => row.account.code)).toEqual([
      ACCOUNT.SALARIES_PAYABLE,
      ACCOUNT.GOSI_PAYABLE,
      ACCOUNT.BASIC_SALARY,
      ACCOUNT.ALLOWANCES,
      ACCOUNT.OVERTIME,
      ACCOUNT.ABSENCE_REVERSAL,
    ]);
    expect(october[0].credit).toBe(7368.75);
    expect(october[1].credit).toBe(731.25);
    const november = trialBalance(entries, accounts, {
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(november).toEqual([]);
  });

  it('separates what the company spent, what it paid and what it still owes', () => {
    const october = trialBalance(entries, accounts, {
      from: '2026-10-01',
      to: '2026-10-31',
    });
    expect(salaryCost(october)).toBe(8100);
    expect(cashOut(october)).toBe(0);
    expect(owed(october)).toBe(8100);

    const november = trialBalance(entries, accounts, {
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(salaryCost(november)).toBe(0);
    expect(cashOut(november)).toBe(7368.75);
  });

  it('totals debits and credits equally', () => {
    const all = trialBalance(entries, accounts, {
      from: '2026-10-01',
      to: '2026-11-30',
    });
    const totals = trialBalanceTotals(all);
    expect(totals.debit).toBe(totals.credit);
  });
});

describe('Local Mode posts payroll to the ledger', () => {
  it('opens the books with the run the seed already paid', () => {
    const state = enterDemo('manager')!;
    const paid = state.payslips.find((p) => p.status === 'paid')!;
    const accrued = state.journal.find(
      (e) => e.source === 'payroll_accrual' && e.source_id === paid.id
    );
    const payment = state.journal.find(
      (e) => e.source === 'payroll_payment' && e.source_id === paid.id
    );

    expect(accrued).toBeDefined();
    expect(payment).toBeDefined();
    expect(accrued!.occurred_on).toBe(monthEndOf(paid.period_month));
    for (const entry of state.journal) {
      expect(entryTotals(entry).balanced).toBe(true);
    }
    const month = trialBalance(state.journal, state.accounts, {
      from: paid.period_month,
      to: toDateInputValue(new Date()),
    });
    expect(salaryCost(month)).toBe(10350);
    expect(cashOut(month)).toBe(10110);
    // The employee's GOSI share is withheld, so the company still owes it.
    expect(owed(month)).toBe(240);
  });

  it('books the cost when the run is approved and the cash when it is paid', () => {
    enterDemo('manager');
    const state = getDemoState()!;
    const [a, b] = state.employees;
    const row = (employeeId: string) => ({
      employee_id: employeeId,
      base: 6000,
      allowances: 2000,
      overtime: 0,
      deductions: 0,
      gosi_employee: 731.25,
      net: 7268.75,
      present_days: 21,
      absent_days: 0,
      unpaid_leave_days: 0,
      overtime_hours: 0,
    });
    demoGeneratePayroll(PERIOD, [row(a.id), row(b.id)]);
    expect(
      getDemoState()!.journal.filter((e) => e.source === 'payroll_accrual')
    ).toHaveLength(1);

    demoApprovePayroll(PERIOD);
    const approved = getDemoState()!.journal.filter(
      (e) => e.source === 'payroll_accrual'
    );
    expect(approved).toHaveLength(3);
    expect(approved.every((e) => entryTotals(e).balanced)).toBe(true);
    expect(
      getDemoState()!.journal.filter((e) => e.source === 'payroll_payment')
    ).toHaveLength(1);

    demoPayPayroll(PERIOD);
    const paid = getDemoState()!.journal.filter(
      (e) => e.source === 'payroll_payment'
    );
    expect(paid).toHaveLength(3);
    expect(paid.every((e) => entryTotals(e).balanced)).toBe(true);
  });

  it('never bills the company twice for the same payslip', () => {
    enterDemo('manager');
    const state = getDemoState()!;
    const [a, b] = state.employees;
    const row = (employeeId: string) => ({
      employee_id: employeeId,
      base: 5000,
      allowances: 0,
      overtime: 0,
      deductions: 0,
      gosi_employee: 0,
      net: 5000,
      present_days: 20,
      absent_days: 0,
      unpaid_leave_days: 0,
      overtime_hours: 0,
    });
    demoGeneratePayroll(PERIOD, [row(a.id), row(b.id)]);
    const ids = getDemoState()!
      .payslips.filter((p) => p.period_month === PERIOD)
      .map((p) => p.id)
      .sort();

    // One payslip moves singly, the other with the whole run, and the run
    // is repeated afterwards — none of it may post the same money twice.
    demoSetPayslipStatus(ids[0], 'approved');
    demoApprovePayroll(PERIOD);
    demoSetPayslipStatus(ids[0], 'paid');
    demoPayPayroll(PERIOD);
    demoApprovePayroll(PERIOD);
    demoPayPayroll(PERIOD);

    const entries = getDemoState()!
      .journal.filter((e) => ids.includes(e.source_id))
      .map((e) => `${e.source_id}:${e.source}`)
      .sort();
    expect(entries).toEqual([
      `${ids[0]}:payroll_accrual`,
      `${ids[0]}:payroll_payment`,
      `${ids[1]}:payroll_accrual`,
      `${ids[1]}:payroll_payment`,
    ]);
  });

  it('shows one month as spent, paid and still owed', () => {
    enterDemo('manager');
    const state = getDemoState()!;
    const employee = state.employees[0];
    demoGeneratePayroll(PERIOD, [
      {
        employee_id: employee.id,
        base: 6000,
        allowances: 1000,
        overtime: 0,
        deductions: 500,
        gosi_employee: 652.5,
        net: 5847.5,
        present_days: 20,
        absent_days: 2,
        unpaid_leave_days: 0,
        overtime_hours: 0,
      },
    ]);
    demoApprovePayroll(PERIOD);

    const month = trialBalance(getDemoState()!.journal, state.accounts, {
      from: PERIOD,
      to: monthEndOf(PERIOD),
    });
    expect(salaryCost(month)).toBe(6500);
    expect(owed(month)).toBe(6500);
    expect(cashOut(month)).toBe(0);
  });
});

describe('the ledger agrees with the payslips', () => {
  it('books exactly what the run pays, owes and withholds', () => {
    enterDemo('manager');
    const state = getDemoState()!;
    const [a, b] = state.employees;
    const row = (employeeId: string, gosi: number) => ({
      employee_id: employeeId,
      base: 6000,
      allowances: 1500,
      overtime: 300,
      deductions: 200,
      gosi_employee: gosi,
      net: 6000 + 1500 + 300 - 200 - gosi,
      present_days: 20,
      absent_days: 1,
      unpaid_leave_days: 0,
      overtime_hours: 4,
    });
    demoGeneratePayroll(PERIOD, [row(a.id, 656.25), row(b.id, 0)]);
    demoApprovePayroll(PERIOD);
    demoPayPayroll(PERIOD);

    const run = getDemoState()!.payslips.filter((p) => p.period_month === PERIOD);
    const net = run.reduce((sum, p) => sum + Number(p.net), 0);
    const withheld = run.reduce((sum, p) => sum + Number(p.gosi_employee), 0);
    const month = trialBalance(getDemoState()!.journal, getDemoState()!.accounts, {
      from: PERIOD,
      to: monthEndOf(PERIOD),
    });

    // The cost is the whole salary, the bank only sees the net, and the
    // gap left in the books is the GOSI share withheld from staff.
    expect(cashOut(month)).toBe(net);
    expect(salaryCost(month)).toBe(net + withheld);
    expect(owed(month)).toBe(withheld);
    const totals = trialBalanceTotals(month);
    expect(totals.debit).toBe(totals.credit);
  });
});
