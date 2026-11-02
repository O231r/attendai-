'use client';

/**
 * Reports (FR-5.10): seven tables, each exportable to Excel and
 * printable to PDF.
 *
 * The builders in lib/reports/build.ts return raw values — ISO
 * dates and numbers — and this component formats them for the
 * screen. That way the CSV keeps dates and amounts machine-readable
 * while the table shows them the way the locale expects.
 *
 * The F3 summary card is generated from period aggregates, never from
 * the rows below it, and it prints on page 1 of the PDF.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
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
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/EmptyState';
import { ReportSummaryCard } from '@/components/ai/ReportSummaryCard';
import {
  FilterBar,
  FilterField,
} from '@/components/shared/FilterControls';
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
import { monthEnd } from '@/lib/analytics/attendance';
import { tableCsv } from '@/lib/export/csv';
import { downloadCsv, safeFilename } from '@/lib/export/download';
import { useDemo } from '@/lib/demo/context';
import { demoId } from '@/lib/demo/seed';
import { demoLogAiAudit } from '@/lib/demo/store';
import {
  aiFeatureEnabled,
  thresholdsFor,
} from '@/lib/ai/rules';
import type {
  ReportSummary,
  ReportSummaryNote,
} from '@/lib/ai/report-summary';
import {
  computeReportAggregates,
  generateReportSummary,
} from '@/lib/ai/report-summary';
import { reportSummaryAction } from '@/app/actions/ai';
import type {
  AiSettingRow,
  AttendanceLog,
  BreakRow,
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

type ReportSort = { index: number; dir: 'asc' | 'desc' };

const NUMERIC_FORMATS: ReportColumnFormat[] = [
  'number',
  'money',
  'hours',
  'minutes',
];

function compareCells(
  format: ReportColumnFormat,
  a: string | number,
  b: string | number
): number {
  if (NUMERIC_FORMATS.includes(format)) {
    return Number(a) - Number(b);
  }
  // Dates and times arrive as ISO strings, so a string compare is
  // chronological. Statuses and names compare lexically.
  return String(a).localeCompare(String(b));
}

export function ReportsView({
  mode,
  employees,
  logs,
  leaves,
  breaks,
  contracts,
  payslips,
  weekendDays,
  companyName,
  locale,
  aiSettings,
  aiCompanyId,
  aiUserId,
  aiUserRole,
}: {
  mode: 'demo' | 'live';
  employees: Employee[];
  logs: AttendanceLog[];
  leaves: LeaveRequest[];
  breaks: BreakRow[];
  contracts: Contract[];
  payslips: Payslip[];
  weekendDays: number[];
  companyName: string;
  locale: string;
  aiSettings: AiSettingRow[];
  /** Only Local Mode writes its own audit row, so only Local Mode
   *  needs the actor: Live Mode derives it from the session
   *  (AI Features Spec §0.1.4). */
  aiCompanyId: string | null;
  aiUserId: string | null;
  aiUserRole: string | null;
}) {
  const t = useTranslations('reports');
  const tc = useTranslations('common');
  const { refreshDemo } = useDemo();
  const today = todayInZone();

  const [kind, setKind] = useState<ReportKind>('monthly');
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [month, setMonth] = useState(() => monthInput(today, -1));
  const [employeeFilter, setEmployeeFilter] = useState('all');
  const [sort, setSort] = useState<ReportSort | null>(null);

  function pickKind(next: ReportKind): void {
    setKind(next);
    setSort(null);
  }

  function toggleSort(index: number): void {
    setSort((current) => {
      if (!current || current.index !== index) {
        return { index, dir: 'asc' };
      }
      if (current.dir === 'asc') return { index, dir: 'desc' };
      return null;
    });
  }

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

  const baseTable = buildReport(kind, {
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

  const employeeOptions = [...employees].sort((a, b) =>
    (a.full_name ?? '').localeCompare(b.full_name ?? '')
  );
  const selectedEmployee =
    employeeFilter === 'all' ? null : employeeById.get(employeeFilter);

  /* F3 — summary over the same window the table shows. */
  const aiEnabled = aiFeatureEnabled(aiSettings, 'F3');
  const summaryFrom =
    kind === 'payroll' ? payrollMonth : kind === 'daily' ? to : from;
  const summaryTo = kind === 'payroll' ? monthEnd(payrollMonth) : to;

  const aggregates = useMemo(
    () =>
      aiEnabled
        ? computeReportAggregates({
            kind,
            employees: selectedEmployee ? [selectedEmployee] : employees,
            logs,
            leaves,
            breaks,
            contracts,
            payroll,
            from: summaryFrom,
            to: summaryTo,
            todayIso: today,
            weekendDays,
            thresholds: thresholdsFor(aiSettings, 'F3'),
          })
        : null,
    [
      aiEnabled,
      kind,
      employees,
      logs,
      leaves,
      breaks,
      contracts,
      payroll,
      selectedEmployee,
      summaryFrom,
      summaryTo,
      today,
      weekendDays,
      aiSettings,
    ]
  );

  // The arrays above are rebuilt on every render, but this string only
  // changes when a reported number does — so it is what the effect
  // watches instead of the aggregates object.
  const aggregateKey = aggregates ? JSON.stringify(aggregates) : '';
  const aggregatesRef = useRef(aggregates);
  useEffect(() => {
    aggregatesRef.current = aggregates;
  });

  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [summaryNote, setSummaryNote] = useState<ReportSummaryNote>(null);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [summaryNonce, setSummaryNonce] = useState(0);

  useEffect(() => {
    if (!aiEnabled || !aggregateKey) {
      setSummary(null);
      setSummaryNote(null);
      return;
    }
    const current = aggregatesRef.current;
    if (!current) return;

    let active = true;
    setSummaryBusy(true);
    void (async () => {
      const language: 'ar' | 'en' = locale === 'ar' ? 'ar' : 'en';
      try {
        let result: {
          summary: ReportSummary | null;
          note: ReportSummaryNote;
        };
        if (mode === 'demo' && aiCompanyId && aiUserId && aiUserRole) {
          const local = await generateReportSummary(current, {
            id: demoId(),
            companyId: aiCompanyId,
            userId: aiUserId,
            role: aiUserRole,
            language,
          });
          // §0.1.5: Local Mode logs the call it just made, in this
          // browser. Nothing to say means nothing was summarised.
          if (local.summary) {
            demoLogAiAudit(local.audit);
            refreshDemo();
          }
          result = local;
        } else {
          result = await reportSummaryAction({
            kind,
            from: summaryFrom,
            to: summaryTo,
            language,
            employeeId: employeeFilter === 'all' ? null : employeeFilter,
          });
        }
        if (!active) return;
        setSummary(result.summary);
        setSummaryNote(result.note);
      } catch {
        if (active) {
          setSummary(null);
          setSummaryNote('provider_fallback');
        }
      } finally {
        if (active) setSummaryBusy(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [
    aggregateKey,
    aiEnabled,
    summaryNonce,
    kind,
    summaryFrom,
    summaryTo,
    employeeFilter,
    locale,
    mode,
    aiCompanyId,
    aiUserId,
    aiUserRole,
    refreshDemo,
  ]);

  // Every report's first column is the employee name, so one filter
  // works across all seven report kinds.
  const filteredRows = selectedEmployee
    ? baseTable.rows.filter(
        (row) => String(row[0]) === (selectedEmployee.full_name ?? '')
      )
    : baseTable.rows;

  const sortedRows = sort
    ? [...filteredRows].sort((a, b) => {
        const valueA = a[sort.index];
        const valueB = b[sort.index];
        const aEmpty = valueA === '' || valueA === null || valueA === undefined;
        const bEmpty = valueB === '' || valueB === null || valueB === undefined;
        // Blank cells stay at the bottom in both directions.
        if (aEmpty || bEmpty) {
          return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
        }
        const order = compareCells(
          baseTable.columns[sort.index].format,
          valueA,
          valueB
        );
        return sort.dir === 'asc' ? order : -order;
      })
    : filteredRows;

  const table = { columns: baseTable.columns, rows: sortedRows };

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
          <p className="mt-0.5 text-xs font-semibold text-slate-500">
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
            onClick={() => pickKind(k)}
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

      <FilterBar>
        {kind === 'daily' ? (
          <FilterField label={t('date')}>
            <Input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              dir="ltr"
              className="h-11 py-0"
            />
          </FilterField>
        ) : kind === 'payroll' ? (
          <FilterField label={t('month')}>
            <Input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              dir="ltr"
              className="h-11 py-0"
            />
          </FilterField>
        ) : kind === 'contracts' ? null : (
          <>
            <FilterField label={t('from')}>
              <Input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                dir="ltr"
                className="h-11 py-0"
              />
            </FilterField>
            <FilterField label={t('to')}>
              <Input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                dir="ltr"
                className="h-11 py-0"
              />
            </FilterField>
          </>
        )}
        <FilterField label={t('columns.employee')} className="min-w-44">
          <Select
            value={employeeFilter}
            onChange={(e) => {
              setEmployeeFilter(e.target.value);
              setSort(null);
            }}
            className="min-w-44"
          >
            <option value="all">{tc('allEmployees')}</option>
            {employeeOptions.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.full_name ?? employee.id.slice(0, 8)}
              </option>
            ))}
          </Select>
        </FilterField>
        {employeeFilter !== 'all' ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setEmployeeFilter('all');
              setSort(null);
            }}
          >
            {tc('clearFilters')}
          </Button>
        ) : null}
        <div className="ms-auto flex items-center gap-3 pb-2">
          <span className="hidden text-[11px] font-semibold text-slate-500 sm:inline">
            {tc('sortHint')}
          </span>
          <Badge variant="default">
            {t('rowCount', { count: table.rows.length })}
          </Badge>
        </div>
      </FilterBar>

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
            {selectedEmployee
              ? ` · ${selectedEmployee.full_name ?? ''}`
              : ''}
          </p>
        </div>

        {aiEnabled ? (
          <ReportSummaryCard
            summary={summary}
            note={summaryNote}
            busy={summaryBusy}
            onRegenerate={() => setSummaryNonce((value) => value + 1)}
          />
        ) : null}

        {table.rows.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={
              selectedEmployee ? tc('noMatches') : t('noRows')
            }
          />
        ) : (
          <Card className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    {table.columns.map((column, index) => {
                      const sortDir =
                        sort?.index === index ? sort.dir : null;
                      const active = sortDir !== null;
                      const SortIcon =
                        sortDir === 'asc'
                          ? ArrowUp
                          : sortDir === 'desc'
                            ? ArrowDown
                            : ArrowUpDown;
                      return (
                        <th
                          key={column.key}
                          aria-sort={
                            sortDir === 'asc'
                              ? 'ascending'
                              : sortDir === 'desc'
                                ? 'descending'
                                : 'none'
                          }
                          className={`px-4 py-3 font-bold ${
                            column.format === 'text'
                              ? 'text-start'
                              : 'text-end'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleSort(index)}
                            title={tc('sortHint')}
                            className="inline-flex items-center gap-1 hover:text-slate-800"
                          >
                            {t(`columns.${column.key}`)}
                            <SortIcon
                              className={`h-3 w-3 print:hidden ${
                                active ? 'text-brand-600' : 'text-slate-500'
                              }`}
                            />
                          </button>
                        </th>
                      );
                    })}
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
