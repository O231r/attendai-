'use client';

/**
 * Monthly payroll run (FR-9.1).
 *
 * The screen is a review before a write: every amount is computed
 * live from the month's attendance and leave, and nothing is saved
 * until the manager presses Generate. After that the table shows the
 * stored draft, marked "out of date" if the recomputed numbers have
 * moved since it was generated.
 *
 * Approved and paid rows are read-only. A recompute must never
 * change an amount someone has signed off on.
 */
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Download,
  FileText,
  RefreshCw,
  SearchX,
  Users,
  Wallet,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/EmptyState';
import {
  FilterBar,
  FilterField,
  SearchField,
} from '@/components/shared/FilterControls';
import { PayslipDialog } from '@/components/payroll/PayslipDialog';
import { useDemo } from '@/lib/demo/context';
import { useRouter } from '@/lib/navigation';
import {
  demoApprovePayroll,
  demoGeneratePayroll,
  demoPayPayroll,
  demoSetPayslipStatus,
} from '@/lib/demo/store';
import {
  computePayroll,
  periodMonthFromInput,
} from '@/lib/payroll/calculate';
import {
  mergePayroll,
  payrollCounts,
  rowTotals,
  type PayrollRow,
} from '@/lib/payroll/rows';
import { formatCurrency, formatNumber, todayInZone } from '@/lib/dates';
import { tableCsv } from '@/lib/export/csv';
import { downloadCsv, safeFilename } from '@/lib/export/download';
import type {
  AttendanceLog,
  Employee,
  LeaveRequest,
  Payslip,
} from '@/lib/supabase/types';

const STATUS_VARIANT: Record<
  PayrollRow['status'],
  'default' | 'warning' | 'success' | 'info'
> = {
  none: 'default',
  draft: 'warning',
  approved: 'info',
  paid: 'success',
};

/** Previous month as a `YYYY-MM` input value — the usual run. */
function defaultMonth(todayIso: string): string {
  const d = new Date(`${todayIso}T00:00:00Z`);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

export function PayrollView({
  mode,
  employees,
  logs,
  leaves,
  payslips,
  weekendDays,
  companyName,
  companyNameAr,
  locale,
}: {
  mode: 'demo' | 'live';
  employees: Employee[];
  logs: AttendanceLog[];
  leaves: LeaveRequest[];
  payslips: Payslip[];
  weekendDays: number[];
  companyName: string;
  companyNameAr?: string | null;
  locale: string;
}) {
  const t = useTranslations('payroll');
  const te = useTranslations('errors');
  const tc = useTranslations('common');
  const { refreshDemo } = useDemo();
  const router = useRouter();
  const localeCode = useLocale();
  void localeCode;

  const today = todayInZone();
  const [month, setMonth] = useState(() => defaultMonth(today));
  const [busy, setBusy] = useState<string | null>(null);
  const [payslipRow, setPayslipRow] = useState<PayrollRow | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | PayrollRow['status']
  >('all');
  const [sort, setSort] = useState<
    'name' | 'nameDesc' | 'netDesc' | 'netAsc' | 'baseDesc' | 'deductionsDesc'
  >('name');

  const periodMonth = periodMonthFromInput(month);
  const computed = computePayroll(employees, logs, leaves, {
    periodMonth,
    todayIso: today,
    weekendDays,
  });
  const monthPayslips = payslips.filter((p) => p.period_month === periodMonth);
  const employeeById = new Map(employees.map((e) => [e.id, e]));
  const rows = mergePayroll(
    computed,
    monthPayslips,
    (id) => employeeById.get(id)?.full_name
  );

  // Filters only change the review table (and its totals), never the
  // run itself: Generate, Approve all and Pay all stay company-wide.
  const search = query.trim().toLowerCase();
  const filteredRows = rows
    .filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!search) return true;
      const employee = employeeById.get(row.employeeId);
      return [
        row.employeeName,
        employee?.national_id_iqama,
        employee?.position,
        employee?.department,
        employee?.email,
      ].some((value) => (value ?? '').toLowerCase().includes(search));
    })
    .sort((a, b) => {
      switch (sort) {
        case 'nameDesc':
          return b.employeeName.localeCompare(a.employeeName);
        case 'netDesc':
          return b.net - a.net;
        case 'netAsc':
          return a.net - b.net;
        case 'baseDesc':
          return b.base - a.base;
        case 'deductionsDesc':
          return b.deductions - a.deductions;
        default:
          return a.employeeName.localeCompare(b.employeeName);
      }
    });
  const totals = rowTotals(filteredRows);
  const counts = payrollCounts(rows);
  const filtersActive = search !== '' || statusFilter !== 'all';

  function clearFilters(): void {
    setQuery('');
    setStatusFilter('all');
  }

  function failure(err: unknown): void {
    const code = (err as Error).message ?? 'unexpected';
    const known = [
      'invalid_transition',
      'payslip_not_found',
      'invalid_period',
      'forbidden',
    ].includes(code);
    toast.error(known ? te(code as never) : code);
  }

  async function generate(): Promise<void> {
    setBusy('generate');
    try {
      const payload = computed.map((d) => ({
        employee_id: d.employeeId,
        base: d.base,
        allowances: d.allowances,
        overtime: d.overtime,
        deductions: d.deductions,
        gosi_employee: d.gosiEmployee,
        net: d.net,
        present_days: d.presentDays,
        absent_days: d.absentDays,
        unpaid_leave_days: d.unpaidLeaveDays,
        overtime_hours: d.overtimeHours,
      }));

      if (mode === 'demo') {
        demoGeneratePayroll(periodMonth, payload);
        refreshDemo();
      } else {
        const { savePayrollDraft } = await import('@/app/actions/payroll');
        await savePayrollDraft(periodMonth, payload);
        router.refresh();
      }
      toast.success(t('generatedToast', { count: payload.length }));
    } catch (err) {
      failure(err);
    } finally {
      setBusy(null);
    }
  }

  async function approveAll(): Promise<void> {
    setBusy('approve-all');
    try {
      if (mode === 'demo') {
        demoApprovePayroll(periodMonth);
        refreshDemo();
      } else {
        const { approvePayroll } = await import('@/app/actions/payroll');
        await approvePayroll(periodMonth);
        router.refresh();
      }
      toast.success(t('approvedToast'));
    } catch (err) {
      failure(err);
    } finally {
      setBusy(null);
    }
  }

  async function payAll(): Promise<void> {
    setBusy('pay-all');
    try {
      if (mode === 'demo') {
        demoPayPayroll(periodMonth);
        refreshDemo();
      } else {
        const { payPayroll } = await import('@/app/actions/payroll');
        await payPayroll(periodMonth);
        router.refresh();
      }
      toast.success(t('paidToast'));
    } catch (err) {
      failure(err);
    } finally {
      setBusy(null);
    }
  }

  async function decide(
    row: PayrollRow,
    status: 'approved' | 'paid'
  ): Promise<void> {
    if (!row.payslipId) return;
    setBusy(row.payslipId);
    try {
      if (mode === 'demo') {
        demoSetPayslipStatus(row.payslipId, status);
        refreshDemo();
      } else {
        const actions = await import('@/app/actions/payroll');
        if (status === 'approved') await actions.approvePayslip(row.payslipId);
        else await actions.payPayslip(row.payslipId);
        router.refresh();
      }
      toast.success(status === 'approved' ? t('approvedToast') : t('paidToast'));
    } catch (err) {
      failure(err);
    } finally {
      setBusy(null);
    }
  }

  function exportCsv(): void {
    const headers = [
      t('employee'),
      t('base'),
      t('allowances'),
      t('overtime'),
      t('deductions'),
      t('gosiEmployee'),
      t('net'),
      t('statusLabel'),
      t('nationalId'),
    ];
    const body = filteredRows.map((r) => {
      const employee = employeeById.get(r.employeeId);
      return [
        r.employeeName,
        r.base,
        r.allowances,
        r.overtime,
        r.deductions,
        r.gosiEmployee,
        r.net,
        t(`statuses.${r.status}`),
        employee?.national_id_iqama ?? '',
      ];
    });
    downloadCsv(
      safeFilename(['payroll', month, companyName]) + '.csv',
      tableCsv(headers, body)
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {t('title')}
          </h1>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">
            {t('subtitle')}
          </p>
        </div>

        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {t('period')}
          </span>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            dir="ltr"
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 focus:border-brand-500 focus:outline-none"
          />
        </label>
      </div>

      {/* Totals */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-600 to-cyan-500 text-white shadow-lg">
            <Wallet className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xl font-extrabold tabular-nums text-slate-900">
              {formatCurrency(totals.net, locale)}
            </p>
            <p className="text-[11px] font-bold text-slate-500">{t('net')}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-400 text-white shadow-lg">
            <Users className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xl font-extrabold tabular-nums text-slate-900">
              {formatNumber(filteredRows.length, locale)}
            </p>
            <p className="text-[11px] font-bold text-slate-500">
              {t('employeesInRun')}
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-400 text-white shadow-lg">
            <Banknote className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xl font-extrabold tabular-nums text-slate-900">
              {formatCurrency(totals.gosiEmployee, locale)}
            </p>
            <p className="text-[11px] font-bold text-slate-500">
              {t('gosiEmployee')}
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500 to-rose-400 text-white shadow-lg">
            <FileText className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xl font-extrabold tabular-nums text-slate-900">
              {formatCurrency(totals.deductions, locale)}
            </p>
            <p className="text-[11px] font-bold text-slate-500">
              {t('deductions')}
            </p>
          </div>
        </Card>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() => void generate()}
          disabled={busy !== null || computed.length === 0}
        >
          <RefreshCw className={`h-4 w-4 ${busy === 'generate' ? 'animate-spin' : ''}`} />
          {rows.some((r) => r.status !== 'none')
            ? t('regenerate')
            : t('generate')}
        </Button>
        <Button
          variant="secondary"
          onClick={() => void approveAll()}
          disabled={busy !== null || counts.draft === 0}
        >
          <CheckCircle2 className="h-4 w-4" />
          {t('approveAll', { count: counts.draft })}
        </Button>
        <Button
          variant="secondary"
          onClick={() => void payAll()}
          disabled={busy !== null || counts.approved === 0}
        >
          <Banknote className="h-4 w-4" />
          {t('payAll', { count: counts.approved })}
        </Button>
        <Button
          variant="ghost"
          onClick={exportCsv}
          disabled={filteredRows.length === 0}
        >
          <Download className="h-4 w-4" />
          {t('exportExcel')}
        </Button>
        <p className="ms-auto text-[11px] font-semibold text-slate-500">
          {t('statusCounts', {
            draft: counts.draft,
            approved: counts.approved,
            paid: counts.paid,
          })}
        </p>
      </div>

      <FilterBar>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={tc('searchEmployees')}
        />
        <FilterField label={t('statusLabel')}>
          <Select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as 'all' | PayrollRow['status']
              )
            }
          >
            <option value="all">{tc('allStatuses')}</option>
            <option value="none">{t('statuses.none')}</option>
            <option value="draft">{t('statuses.draft')}</option>
            <option value="approved">{t('statuses.approved')}</option>
            <option value="paid">{t('statuses.paid')}</option>
          </Select>
        </FilterField>
        <FilterField label={tc('sortBy')}>
          <Select
            value={sort}
            onChange={(e) =>
              setSort(
                e.target.value as
                  | 'name'
                  | 'nameDesc'
                  | 'netDesc'
                  | 'netAsc'
                  | 'baseDesc'
                  | 'deductionsDesc'
              )
            }
          >
            <option value="name">{tc('sortNameAsc')}</option>
            <option value="nameDesc">{tc('sortNameDesc')}</option>
            <option value="netDesc">{`${t('net')} ↓`}</option>
            <option value="netAsc">{`${t('net')} ↑`}</option>
            <option value="baseDesc">{`${t('base')} ↓`}</option>
            <option value="deductionsDesc">{`${t('deductions')} ↓`}</option>
          </Select>
        </FilterField>
        {filtersActive ? (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            {tc('clearFilters')}
          </Button>
        ) : null}
        <p className="ms-auto pb-2 text-[11px] font-semibold text-slate-500">
          {tc('showing', {
            shown: filteredRows.length,
            total: rows.length,
          })}
        </p>
      </FilterBar>

      {filteredRows.length === 0 ? (
        filtersActive ? (
          <EmptyState
            icon={SearchX}
            title={tc('noMatches')}
            action={
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                {tc('clearFilters')}
              </Button>
            }
          />
        ) : (
          <EmptyState icon={Wallet} title={t('noEmployees')} />
        )
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-start font-bold">
                    {t('employee')}
                  </th>
                  <th className="px-3 py-3 text-end font-bold">{t('base')}</th>
                  <th className="px-3 py-3 text-end font-bold">
                    {t('allowances')}
                  </th>
                  <th className="px-3 py-3 text-end font-bold">
                    {t('overtime')}
                  </th>
                  <th className="px-3 py-3 text-end font-bold">
                    {t('deductions')}
                  </th>
                  <th className="px-3 py-3 text-end font-bold">
                    {t('gosiEmployee')}
                  </th>
                  <th className="px-3 py-3 text-end font-bold">{t('net')}</th>
                  <th className="px-3 py-3 text-center font-bold">
                    {t('statusLabel')}
                  </th>
                  <th className="px-3 py-3 text-end font-bold">
                    {t('actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => {
                  const warned = row.warnings.length > 0;
                  return (
                    <tr key={row.employeeId} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-800">
                            {row.employeeName}
                          </span>
                          {warned ? (
                            <span
                              title={row.warnings
                                .map((w) => t(`warnings.${w}`))
                                .join(' · ')}
                              className="text-amber-500"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" />
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[11px] font-semibold text-slate-500">
                          {t('daysSummary', {
                            present: row.presentDays,
                            absent: row.absentDays,
                            leave: row.paidLeaveDays + row.unpaidLeaveDays,
                          })}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-end tabular-nums text-slate-700">
                        {formatCurrency(row.base, locale)}
                      </td>
                      <td className="px-3 py-3 text-end tabular-nums text-slate-700">
                        {formatCurrency(row.allowances, locale)}
                      </td>
                      <td className="px-3 py-3 text-end tabular-nums text-slate-700">
                        {formatCurrency(row.overtime, locale)}
                      </td>
                      <td className="px-3 py-3 text-end tabular-nums text-red-600">
                        {formatCurrency(row.deductions, locale)}
                      </td>
                      <td className="px-3 py-3 text-end tabular-nums text-red-600">
                        {formatCurrency(row.gosiEmployee, locale)}
                      </td>
                      <td className="px-3 py-3 text-end font-extrabold tabular-nums text-slate-900">
                        {formatCurrency(row.net, locale)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Badge variant={STATUS_VARIANT[row.status]}>
                          {t(`statuses.${row.status}`)}
                        </Badge>
                        {row.stale ? (
                          <p className="mt-1 text-[10px] font-bold text-amber-600">
                            {t('outOfDate')}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {row.status === 'draft' || row.status === 'none' ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy !== null || row.status === 'none'}
                              onClick={() => void decide(row, 'approved')}
                            >
                              {t('approve')}
                            </Button>
                          ) : null}
                          {row.status === 'approved' ? (
                            <Button
                              size="sm"
                              disabled={busy !== null}
                              onClick={() => void decide(row, 'paid')}
                            >
                              {t('markPaid')}
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setPayslipRow(row)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            {t('payslip')}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-50 text-sm">
                <tr>
                  <td className="px-4 py-3 font-extrabold text-slate-700">
                    {t('totals')}
                  </td>
                  <td className="px-3 py-3 text-end font-bold tabular-nums">
                    {formatCurrency(totals.base, locale)}
                  </td>
                  <td className="px-3 py-3 text-end font-bold tabular-nums">
                    {formatCurrency(totals.allowances, locale)}
                  </td>
                  <td className="px-3 py-3 text-end font-bold tabular-nums">
                    {formatCurrency(totals.overtime, locale)}
                  </td>
                  <td className="px-3 py-3 text-end font-bold tabular-nums text-red-600">
                    {formatCurrency(totals.deductions, locale)}
                  </td>
                  <td className="px-3 py-3 text-end font-bold tabular-nums text-red-600">
                    {formatCurrency(totals.gosiEmployee, locale)}
                  </td>
                  <td className="px-3 py-3 text-end font-extrabold tabular-nums">
                    {formatCurrency(totals.net, locale)}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      <PayslipDialog
        open={payslipRow !== null}
        onClose={() => setPayslipRow(null)}
        row={payslipRow}
        locale={locale}
        companyName={companyName}
        companyNameAr={companyNameAr}
        employee={
          payslipRow ? employeeById.get(payslipRow.employeeId) ?? null : null
        }
      />
    </div>
  );
}
