/**
 * Payroll ledger (double-entry).
 *
 * The rule this module exists to enforce: a salary is an expense the
 * company owes before it is money that leaves the bank, and the two are
 * different events. Approving a payroll run books the cost and the
 * liabilities; paying it moves cash. Each entry must balance on its own
 * — total debits equal total credits to the halala — which is what makes
 * the numbers on a report traceable back to a run the HR manager
 * approved rather than accepted on faith.
 *
 * It reports only. Nothing here changes what a payslip pays: the amounts
 * come from the payslip the payroll engine already produced, and an
 * employer-side GOSI share is deliberately absent because a payslip
 * carries no such figure to post.
 */
import { round2 } from '@/lib/payroll/calculate';

export type AccountKind = 'asset' | 'liability' | 'expense';

export interface Account {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  kind: AccountKind;
}

export interface JournalLine {
  account_code: string;
  debit: number;
  credit: number;
}

export type JournalSource = 'payroll_accrual' | 'payroll_payment';

export interface JournalEntry {
  id: string;
  company_id: string;
  /** YYYY-MM-DD, in the company's own date zone. */
  occurred_on: string;
  source: JournalSource;
  /** Payslip id: one entry per payslip per event, so a rerun cannot double-post. */
  source_id: string;
  memo: string;
  lines: JournalLine[];
}

/**
 * The line a payslip must produce for the books to tie to the money.
 * Nullable because the payslip columns are: a run that never wrote a
 * figure owed nothing, which is how the ledger reads it too.
 */
export interface PayslipLines {
  id: string;
  company_id: string;
  period_month: string;
  base: number | null;
  allowances: number | null;
  overtime: number | null;
  deductions: number | null;
  gosi_employee: number | null;
  net: number | null;
}

function amount(value: number | null): number {
  return round2(Number(value ?? 0));
}

export const ACCOUNT = {
  BANK: '1010',
  SALARIES_PAYABLE: '2100',
  GOSI_PAYABLE: '2110',
  BASIC_SALARY: '5000',
  ALLOWANCES: '5010',
  OVERTIME: '5020',
  ABSENCE_REVERSAL: '5030',
} as const;

export const DEFAULT_ACCOUNT_CODES: Omit<Account, 'id'>[] = [
  {
    code: ACCOUNT.BANK,
    name_en: 'Bank — payroll account',
    name_ar: 'البنك — حساب الرواتب',
    kind: 'asset',
  },
  {
    code: ACCOUNT.SALARIES_PAYABLE,
    name_en: 'Net salaries payable',
    name_ar: 'صافي الرواتب المستحقة',
    kind: 'liability',
  },
  {
    code: ACCOUNT.GOSI_PAYABLE,
    name_en: 'GOSI withheld payable',
    name_ar: 'حصة الموظف بالتأمينات مستحقة',
    kind: 'liability',
  },
  {
    code: ACCOUNT.BASIC_SALARY,
    name_en: 'Basic salary expense',
    name_ar: 'مصروف الراتب الأساسي',
    kind: 'expense',
  },
  {
    code: ACCOUNT.ALLOWANCES,
    name_en: 'Allowances expense',
    name_ar: 'مصروف البدلات',
    kind: 'expense',
  },
  {
    code: ACCOUNT.OVERTIME,
    name_en: 'Overtime expense',
    name_ar: 'مصروف العمل الإضافي',
    kind: 'expense',
  },
  {
    code: ACCOUNT.ABSENCE_REVERSAL,
    name_en: 'Unpaid absence reversal',
    name_ar: 'عكس أيام الغياب غير المدفوعة',
    kind: 'expense',
  },
];

export function buildChartOfAccounts(idFor: (code: string) => string): Account[] {
  return DEFAULT_ACCOUNT_CODES.map((account) => ({
    ...account,
    id: idFor(account.code),
  }));
}

export function hasAccountFor(accounts: Account[]): boolean {
  return DEFAULT_ACCOUNT_CODES.every((seed) =>
    accounts.some((account) => account.code === seed.code)
  );
}

function line(account_code: string, debit: number, credit: number): JournalLine {
  return { account_code, debit: round2(debit), credit: round2(credit) };
}

/**
 * Cost of an approved payslip. Deductions (unpaid absence and unpaid
 * leave) are not money owed to anybody, so they are booked back against
 * the salary expense instead of sitting in a payable account.
 */
export function payrollAccrual(
  payslip: PayslipLines,
  options: { id: string; employeeName: string; occurredOn: string }
): JournalEntry {
  const lines = [
    line(ACCOUNT.BASIC_SALARY, amount(payslip.base), 0),
    line(ACCOUNT.ALLOWANCES, amount(payslip.allowances), 0),
    line(ACCOUNT.OVERTIME, amount(payslip.overtime), 0),
    line(ACCOUNT.ABSENCE_REVERSAL, 0, amount(payslip.deductions)),
    line(ACCOUNT.GOSI_PAYABLE, 0, amount(payslip.gosi_employee)),
    line(ACCOUNT.SALARIES_PAYABLE, 0, amount(payslip.net)),
  ].filter((entry) => entry.debit > 0 || entry.credit > 0);

  return {
    id: options.id,
    company_id: payslip.company_id,
    occurred_on: options.occurredOn,
    source: 'payroll_accrual',
    source_id: payslip.id,
    memo: `${payslip.period_month} — ${options.employeeName}`,
    lines,
  };
}

/** Cash out of the bank for one paid payslip. */
export function payrollPayment(
  payslip: PayslipLines,
  options: { id: string; employeeName: string; occurredOn: string }
): JournalEntry {
  return {
    id: options.id,
    company_id: payslip.company_id,
    occurred_on: options.occurredOn,
    source: 'payroll_payment',
    source_id: payslip.id,
    memo: `${payslip.period_month} — ${options.employeeName}`,
    lines: [
      line(ACCOUNT.SALARIES_PAYABLE, amount(payslip.net), 0),
      line(ACCOUNT.BANK, 0, amount(payslip.net)),
    ],
  };
}

export function entryTotals(entry: JournalEntry): {
  debit: number;
  credit: number;
  balanced: boolean;
} {
  const debit = round2(
    entry.lines.reduce((sum, l) => sum + l.debit, 0)
  );
  const credit = round2(
    entry.lines.reduce((sum, l) => sum + l.credit, 0)
  );
  // Half a halala: the amounts are rounded per line, so an entry that is
  // right can differ from its own total by less than a unit of currency.
  return { debit, credit, balanced: Math.abs(debit - credit) < 0.005 };
}

export interface TrialBalanceRow {
  account: Account;
  debit: number;
  credit: number;
}

/**
 * Debits and credits per account over a period. Accounts with nothing in
 * it are left out, so a month that has not run payroll reads as empty
 * rather than as a wall of zeros.
 */
export function trialBalance(
  entries: JournalEntry[],
  accounts: Account[],
  period: { from: string; to: string }
): TrialBalanceRow[] {
  const byCode = new Map<string, { debit: number; credit: number }>();
  for (const entry of entries) {
    if (entry.occurred_on < period.from || entry.occurred_on > period.to) {
      continue;
    }
    for (const l of entry.lines) {
      const total = byCode.get(l.account_code) ?? { debit: 0, credit: 0 };
      total.debit = round2(total.debit + l.debit);
      total.credit = round2(total.credit + l.credit);
      byCode.set(l.account_code, total);
    }
  }

  return accounts
    .filter((account) => byCode.has(account.code))
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((account) => ({
      account,
      debit: byCode.get(account.code)?.debit ?? 0,
      credit: byCode.get(account.code)?.credit ?? 0,
    }));
}

export function trialBalanceTotals(rows: TrialBalanceRow[]): {
  debit: number;
  credit: number;
} {
  return {
    debit: round2(rows.reduce((sum, row) => sum + row.debit, 0)),
    credit: round2(rows.reduce((sum, row) => sum + row.credit, 0)),
  };
}

/** Net cost of the salaries booked in a period, expense accounts only. */
export function salaryCost(rows: TrialBalanceRow[]): number {
  return round2(
    rows
      .filter((row) => row.account.kind === 'expense')
      .reduce((sum, row) => sum + row.debit - row.credit, 0)
  );
}

/** What actually left the bank account in the period. */
export function cashOut(rows: TrialBalanceRow[]): number {
  return round2(
    rows
      .filter((row) => row.account.code === ACCOUNT.BANK)
      .reduce((sum, row) => sum + row.credit - row.debit, 0)
  );
}

/** Still owed to staff and to GOSI at the end of the period. */
export function owed(rows: TrialBalanceRow[]): number {
  return round2(
    rows
      .filter((row) => row.account.kind === 'liability')
      .reduce((sum, row) => sum + row.credit - row.debit, 0)
  );
}
