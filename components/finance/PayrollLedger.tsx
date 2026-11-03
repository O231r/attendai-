'use client';

/**
 * Payroll ledger — read-only.
 *
 * The accounting rule made visible: what the company owed when a run was
 * approved, what left the bank when it was paid, and the difference it
 * still owes. Every figure comes from the journal entries, so a trial
 * balance can be followed line by line back to a payslip.
 *
 * Nothing here can change a payout. There is no write path in this
 * component; posting happens where payroll is approved or paid.
 */
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { BookOpenText, Scale, Wallet } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/EmptyState';
import { FilterBar, FilterField } from '@/components/shared/FilterControls';
import {
  entryTotals,
  hasAccountFor,
  salaryCost,
  cashOut,
  owed,
  trialBalance,
  trialBalanceTotals,
  type Account,
  type JournalEntry,
} from '@/lib/accounting/ledger';
import { monthEndOf, monthStartOf } from '@/lib/payroll/calculate';
import { formatCurrency, formatDate, todayInZone } from '@/lib/dates';

function accountName(account: Account, locale: string): string {
  return locale.startsWith('ar') ? account.name_ar : account.name_en;
}

export function PayrollLedger({
  accounts,
  journal,
  locale,
}: {
  accounts: Account[];
  journal: JournalEntry[];
  locale: string;
}) {
  const t = useTranslations('finance.ledger');
  const [month, setMonth] = useState(todayInZone().slice(0, 7));

  const from = monthStartOf(`${month}-01`);
  const to = monthEndOf(`${month}-01`);
  const rows = trialBalance(journal, accounts, { from, to });
  const totals = trialBalanceTotals(rows);
  const entries = journal
    .filter((e) => e.occurred_on >= from && e.occurred_on <= to)
    .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on));
  const unbalanced = entries.filter((e) => !entryTotals(e).balanced);

  if (!hasAccountFor(accounts)) {
    return (
      <section id="finance-ledger">
        <h2 className="mb-5 text-lg font-extrabold text-slate-900">
          {t('title')}
        </h2>
        <Card className="p-6">
          <p className="text-sm font-bold text-red-600">{t('missingChart')}</p>
        </Card>
      </section>
    );
  }

  return (
    <section id="finance-ledger" data-month={month} className="space-y-5">
      <div>
        <h2 className="text-lg font-extrabold text-slate-900">
          {t('title')}
        </h2>
        <p className="mt-1 max-w-3xl text-xs font-semibold text-slate-500">
          {t('hint')}
        </p>
      </div>

      <FilterBar>
        <FilterField label={t('month')}>
          <Select
            id="ledger-month"
            value={month}
            onChange={(e) => setMonth(e.target.value.slice(0, 7))}
          >
            {monthsInRange(journal).map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </FilterField>
        <p className="ms-auto pb-2 text-[11px] font-semibold text-slate-500">
          {formatDate(from, locale)} — {formatDate(to, locale)}
        </p>
      </FilterBar>

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryTile
          id="ledger-accrued"
          icon={<Scale className="h-5 w-5" />}
          gradient="from-brand-600 to-cyan-500"
          value={salaryCost(rows)}
          label={t('accrued')}
          locale={locale}
        />
        <SummaryTile
          id="ledger-paid"
          icon={<Wallet className="h-5 w-5" />}
          gradient="from-emerald-500 to-teal-400"
          value={cashOut(rows)}
          label={t('paid')}
          locale={locale}
        />
        <SummaryTile
          id="ledger-owed"
          icon={<BookOpenText className="h-5 w-5" />}
          gradient="from-amber-500 to-orange-400"
          value={owed(rows)}
          label={t('owed')}
          locale={locale}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={BookOpenText} title={t('noEntries')} />
      ) : (
        <>
          <Card id="ledger-trial-balance" className="p-0">
            <CardHeader className="px-5 pt-5">
              <CardTitle>{t('trialBalance')}</CardTitle>
            </CardHeader>
            <div className="overflow-x-auto px-5 pb-5 pt-3">
              <table className="w-full text-sm">
                <caption className="sr-only">{t('trialBalance')}</caption>
                <thead>
                  <tr className="text-xs font-bold text-slate-500">
                    <th className="pb-2 text-start">{t('account')}</th>
                    <th className="pb-2 text-end">{t('debit')}</th>
                    <th className="pb-2 text-end">{t('credit')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => (
                    <tr key={row.account.id}>
                      <td className="py-2.5">
                        <span className="font-bold text-slate-800">
                          {accountName(row.account, locale)}
                        </span>
                        <span
                          className="ms-2 text-[11px] font-semibold text-slate-400"
                          dir="ltr"
                        >
                          {row.account.code}
                        </span>
                      </td>
                      <td className="py-2.5 text-end font-semibold text-slate-900">
                        {row.debit > 0 ? formatCurrency(row.debit, locale) : ''}
                      </td>
                      <td className="py-2.5 text-end font-semibold text-slate-900">
                        {row.credit > 0 ? formatCurrency(row.credit, locale) : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 text-sm font-extrabold text-slate-900">
                    <td className="pt-2.5">{t('total')}</td>
                    <td className="pt-2.5 text-end" data-total="debit">
                      {formatCurrency(totals.debit, locale)}
                    </td>
                    <td className="pt-2.5 text-end" data-total="credit">
                      {formatCurrency(totals.credit, locale)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {unbalanced.length > 0 ? (
              <p id="ledger-balance" className="px-5 pb-5 text-xs font-bold text-red-600">
                {t('unbalanced')}
              </p>
            ) : (
              <p id="ledger-balance" className="px-5 pb-5 text-xs font-semibold text-emerald-700">
                {t('balanced')}
              </p>
            )}
          </Card>

          <Card id="ledger-entries" className="p-0">
            <CardHeader className="px-5 pt-5">
              <CardTitle>{t('entries')}</CardTitle>
            </CardHeader>
            <ul className="divide-y divide-slate-100 px-5 pb-2 pt-3">
              {entries.map((entry) => {
                const totalsForEntry = entryTotals(entry);
                return (
                  <li
                    key={entry.id}
                    data-entry={entry.source}
                    className="py-3.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          entry.source === 'payroll_payment'
                            ? 'success'
                            : 'info'
                        }
                      >
                        {t(
                          entry.source === 'payroll_accrual'
                            ? 'accrual'
                            : 'payment'
                        )}
                      </Badge>
                      <span className="text-xs font-semibold text-slate-500">
                        {formatDate(entry.occurred_on, locale)}
                      </span>
                      <span className="text-sm font-bold text-slate-800">
                        {entry.memo}
                      </span>
                      {!totalsForEntry.balanced ? (
                        <Badge variant="danger">{t('unbalancedShort')}</Badge>
                      ) : null}
                    </div>
                    <ul className="mt-2 grid gap-x-6 gap-y-1 text-xs font-semibold text-slate-600 sm:grid-cols-2">
                      {entry.lines.map((line) => {
                        const account = accounts.find(
                          (a) => a.code === line.account_code
                        );
                        return (
                          <li
                            key={`${entry.id}-${line.account_code}`}
                            className="flex items-center justify-between gap-2"
                          >
                            <span>
                              {account
                                ? accountName(account, locale)
                                : line.account_code}
                            </span>
                            <span>
                              {line.debit > 0
                                ? `${t('debit')} ${formatCurrency(line.debit, locale)}`
                                : `${t('credit')} ${formatCurrency(line.credit, locale)}`}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      )}
    </section>
  );
}

function SummaryTile({
  id,
  icon,
  gradient,
  value,
  label,
  locale,
}: {
  id: string;
  icon: ReactNode;
  gradient: string;
  value: number;
  label: string;
  locale: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-3">
        <span
          className={`flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br ${gradient} text-white shadow-lg`}
        >
          {icon}
        </span>
        <div>
          <p id={id} className="text-2xl font-extrabold text-slate-900">
            {formatCurrency(value, locale)}
          </p>
          <p className="text-xs font-bold text-slate-500">{label}</p>
        </div>
      </div>
    </Card>
  );
}

/** Every month the books actually contain, newest first, plus this one. */
function monthsInRange(journal: JournalEntry[]): string[] {
  const months = new Set<string>([todayInZone().slice(0, 7)]);
  for (const entry of journal) {
    months.add(entry.occurred_on.slice(0, 7));
  }
  return [...months].sort((a, b) => b.localeCompare(a));
}
