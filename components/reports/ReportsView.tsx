'use client';

/**
 * Reports (FR-5.10): seven tables, each exportable to Excel and
 * printable to PDF.
 *
 * The builders in lib/reports/build.ts return raw values — ISO
 * dates and numbers — and this component formats them for the
 * screen. That way the CSV keeps dates and amounts machine-readable
 * while the table shows them the way the locale expects.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  CalendarDays,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  UserMinus,
  Wallet,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import {
  buildReport,
  type ReportColumnFormat,
  type ReportKind,
} from '@/lib/reports/build';
import {
  computePayroll,
  periodMonthFromInput,
} from '@/lib/payroll/calculate';
import { mergePayroll } from '@/lib/payroll/rows';
import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatTime,
  todayInZone,
} from '@/lib/dates';
import { tableCsv } from '@/lib/export/csv';
import { downloadCsv, safeFilename } from '@/lib/export/download';
import type {
  AttendanceLog,
  Contract,
  Employee,
  LeaveRequest,
  Payslip,
} from '@/lib/supabase/types';

const KINDS: {
  kind: ReportKind;
  icon: typeof CalendarDays;
}[] = [
  { kind: 'daily', icon: CalendarDays },
  { kind: 'monthly', icon: FileSpreadsheet },
  { kind: 'lateness', icon: Clock },
  { kind: 'leave', icon: UserMinus },
  { kind: 'overtime', icon: Clock },
  { kind: 'contracts', icon: FileText },
  { kind: 'payroll', icon: Wallet },
];

function monthInput(todayIso: string, offset: number): string {
  const d = new Date(`${todayIso}T00:00:00Z`);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 7);
}

export function ReportsView({
  mode,
  employees,
  logs,
  leaves,
  contracts,
  payslips,
  weekendDays,
  companyName,
  locale,
}: {
  mode: 'demo' | 'live';
  employees: Employee[];
  logs: AttendanceLog[];
  leaves: LeaveRequest[];
  contracts: Contract[];
  payslips: Payslip[];
  weekendDays: number[];
  companyName: string;
  locale: string;
}) {
  const t = useTranslations('reports');
  const today = todayInZone();

  const [kind, setKind] = useState<ReportKind>('monthly');
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [month, setMonth] = useState(() => monthInput(today, -1));

  void mode;

  const payrollMonth = periodMonthFromInput(month);
  const employeeById = new Map(employees.map((e) => [e.id, e]));
  const payroll = mergePayroll(
    computePayroll(employees, logs, leaves, {
      periodMonth: payrollMonth,
      todayIso: today,
      weekendDays,
    }),
    payslips.filter((p) => p.period_month === payrollMonth),
    (id) => employeeById.get(id)?.full_name
  );

  const table = buildReport(kind, {
    employees,
    logs,
    leaves,
    contracts,
    payroll,
    from: kind === 'daily' ? to : from,
    to,
    todayIso: today,
    weekendDays,
  });

  function display(format: ReportColumnFormat, value: string | number): string {
    if (value === '' || value === null || value === undefined) return '—';
    switch (format) {
      case 'date':
        return formatDate(String(value), locale);
      case 'time':
        return formatTime(String(value), locale);
      case 'money':
        return formatCurrency(Number(value), locale);
      case 'number':
        return formatNumber(Number(value), locale);
      case 'hours':
        return `${formatNumber(Number(value), locale)} ${t('hours')}`;
      case 'minutes':
        return `${formatNumber(Number(value), locale)} ${t('minutes')}`;
      case 'status':
      case 'leaveType':
      case 'contractType':
      case 'payrollStatus':
        return t(`values.${value}`);
      default:
        return String(value);
    }
  }

  function exportCsv(): void {
    const headers = table.columns.map((c) => t(`columns.${c.key}`));
    const rows = table.rows.map((row) =>
      row.map((value, index) => {
        const format = table.columns[index].format;
        if (
          format === 'status' ||
          format === 'leaveType' ||
          format === 'contractType' ||
          format === 'payrollStatus'
        ) {
          return t(`values.${value}`);
        }
        return value;
      })
    );
    const range = kind === 'payroll' ? month : kind === 'daily' ? to : `${from}_${to}`;
    downloadCsv(
      safeFilename(['report', kind, range, companyName]) + '.csv',
      tableCsv(headers, rows)
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {t('title')}
          </h1>
          <p className="mt-0.5 text-xs font-semibold text-slate-400">
            {t('subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            {t('printPdf')}
          </Button>
          <Button onClick={exportCsv} disabled={table.rows.length === 0}>
            <Download className="h-4 w-4" />
            {t('exportExcel')}
          </Button>
        </div>
      </div>

      {/* Report picker */}
      <div className="flex flex-wrap gap-2 print:hidden">
        {KINDS.map(({ kind: k, icon: Icon }) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            aria-pressed={kind === k}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
              kind === k
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {t(`kinds.${k}`)}
          </button>
        ))}
      </div>

      {/* Range */}
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        {kind === 'daily' ? (
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">
              {t('date')}
            </span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              dir="ltr"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 focus:border-brand-500 focus:outline-none"
            />
          </label>
        ) : kind === 'payroll' ? (
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">
              {t('month')}
            </span>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              dir="ltr"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 focus:border-brand-500 focus:outline-none"
            />
          </label>
        ) : kind === 'contracts' ? null : (
          <>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">
                {t('from')}
              </span>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                dir="ltr"
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 focus:border-brand-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">
                {t('to')}
              </span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                dir="ltr"
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 focus:border-brand-500 focus:outline-none"
              />
            </label>
          </>
        )}
        <Badge variant="default" className="mb-1">
          {t('rowCount', { count: table.rows.length })}
        </Badge>
      </div>

      <div id="report-print">
        <div className="mb-3 hidden print:block">
          <h2 className="text-lg font-extrabold">{t(`kinds.${kind}`)}</h2>
          <p className="text-xs text-slate-500">
            {companyName} ·{' '}
            {kind === 'payroll'
              ? month
              : kind === 'daily'
                ? formatDate(to, locale)
                : `${formatDate(from, locale)} — ${formatDate(to, locale)}`}
          </p>
        </div>

        {table.rows.length === 0 ? (
          <EmptyState icon={FileText} title={t('noRows')} />
        ) : (
          <Card className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    {table.columns.map((column) => (
                      <th
                        key={column.key}
                        className={`px-4 py-3 font-bold ${
                          column.format === 'text'
                            ? 'text-start'
                            : 'text-end'
                        }`}
                      >
                        {t(`columns.${column.key}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {table.rows.map((row, rowIndex) => (
                    <tr
                      key={`${kind}-${rowIndex}`}
                      className="hover:bg-slate-50/60"
                    >
                      {row.map((value, cellIndex) => {
                        const column = table.columns[cellIndex];
                        return (
                          <td
                            key={column.key}
                            className={`px-4 py-2.5 ${
                              column.format === 'text'
                                ? 'text-start font-semibold text-slate-800'
                                : 'text-end tabular-nums text-slate-600'
                            }`}
                          >
                            {display(column.format, value)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
