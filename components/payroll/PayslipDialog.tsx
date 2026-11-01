'use client';

/**
 * Bilingual payslip (FR-9.2).
 *
 * Printed through the browser rather than rendered to PDF on the
 * server. Arabic needs contextual letter shaping and a font that
 * covers it; a browser already does both correctly, whereas a
 * server-side PDF library needs HarfBuzz and a bundled font to get
 * the same result. "Save as PDF" in the print dialog produces a
 * valid A4 Arabic + English payslip with no extra dependency.
 *
 * The print stylesheet lives in globals.css and shows only
 * #payslip-print.
 */
import { useTranslations } from 'next-intl';
import { Printer, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatCurrency, formatDate } from '@/lib/dates';
import type { PayrollRow } from '@/lib/payroll/rows';
import type { Employee } from '@/lib/supabase/types';

export function PayslipDialog({
  open,
  onClose,
  row,
  locale,
  companyName,
  companyNameAr,
  employee,
}: {
  open: boolean;
  onClose: () => void;
  row: PayrollRow | null;
  locale: string;
  companyName: string;
  companyNameAr?: string | null;
  employee?: Employee | null;
}) {
  const t = useTranslations('payroll');
  if (!open || !row) return null;

  const earnings: { en: string; ar: string; value: number }[] = [
    { en: t('base'), ar: t('baseAr'), value: row.base },
    {
      en: t('allowances'),
      ar: t('allowancesAr'),
      value: row.allowances,
    },
    { en: t('overtime'), ar: t('overtimeAr'), value: row.overtime },
  ];

  const deductions: { en: string; ar: string; value: number }[] = [
    {
      en: t('deductions'),
      ar: t('deductionsAr'),
      value: row.deductions,
    },
    {
      en: t('gosiEmployee'),
      ar: t('gosiAr'),
      value: row.gosiEmployee,
    },
  ];

  const gross = row.base + row.allowances + row.overtime;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm print:block print:overflow-visible print:bg-white print:p-0"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('payslip')}
        className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl print:max-w-none print:rounded-none print:shadow-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3 print:hidden">
          <h2 className="text-sm font-extrabold text-slate-900">
            {t('payslip')}
          </h2>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              {t('printSave')}
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close')}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div id="payslip-print" className="bg-white p-6 text-slate-900">
          <header className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
            <div>
              <p className="text-lg font-extrabold leading-tight">
                {companyName}
              </p>
              {companyNameAr ? (
                <p dir="rtl" className="text-sm font-bold text-slate-700">
                  {companyNameAr}
                </p>
              ) : null}
            </div>
            <div className="text-end">
              <p className="text-base font-extrabold">{t('payslip')}</p>
              <p dir="rtl" className="text-sm font-bold text-slate-600">
                قسيمة الراتب
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-500">
                {formatDate(row.periodMonth, locale)}
              </p>
            </div>
          </header>

          <section className="mt-4 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
            <div className="flex justify-between gap-3 border-b border-dotted border-slate-200 py-1">
              <span className="font-semibold text-slate-500">
                {t('employee')}
              </span>
              <span className="font-bold">{row.employeeName}</span>
            </div>
            <div className="flex justify-between gap-3 border-b border-dotted border-slate-200 py-1">
              <span dir="rtl" className="font-semibold text-slate-500">
                اسم الموظف
              </span>
              <span dir="rtl" className="font-bold">
                {employee?.full_name_ar ?? row.employeeName}
              </span>
            </div>
            <div className="flex justify-between gap-3 border-b border-dotted border-slate-200 py-1">
              <span className="font-semibold text-slate-500">
                {t('position')}
              </span>
              <span className="font-bold">{employee?.position ?? '—'}</span>
            </div>
            <div className="flex justify-between gap-3 border-b border-dotted border-slate-200 py-1">
              <span className="font-semibold text-slate-500">
                {t('nationalId')}
              </span>
              <span className="font-bold" dir="ltr">
                {employee?.national_id_iqama ?? '—'}
              </span>
            </div>
          </section>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <section>
              <h3 className="mb-1 flex items-baseline justify-between border-b border-slate-300 pb-1 text-xs font-extrabold uppercase tracking-wide text-slate-600">
                <span>{t('earnings')}</span>
                <span dir="rtl">الاستحقاقات</span>
              </h3>
              <ul className="space-y-1 text-xs">
                {earnings.map((line) => (
                  <li
                    key={line.en}
                    className="flex items-baseline justify-between gap-2 py-0.5"
                  >
                    <span className="text-slate-600">
                      {line.en}
                      <span dir="rtl" className="ms-2 text-slate-500">
                        {line.ar}
                      </span>
                    </span>
                    <span className="font-bold tabular-nums">
                      {formatCurrency(line.value, locale)}
                    </span>
                  </li>
                ))}
                <li className="flex justify-between border-t border-slate-200 pt-1 font-extrabold">
                  <span>{t('gross')}</span>
                  <span className="tabular-nums">
                    {formatCurrency(gross, locale)}
                  </span>
                </li>
              </ul>
            </section>

            <section>
              <h3 className="mb-1 flex items-baseline justify-between border-b border-slate-300 pb-1 text-xs font-extrabold uppercase tracking-wide text-slate-600">
                <span>{t('deductionList')}</span>
                <span dir="rtl">الاستقطاعات</span>
              </h3>
              <ul className="space-y-1 text-xs">
                {deductions.map((line) => (
                  <li
                    key={line.en}
                    className="flex items-baseline justify-between gap-2 py-0.5"
                  >
                    <span className="text-slate-600">
                      {line.en}
                      <span dir="rtl" className="ms-2 text-slate-500">
                        {line.ar}
                      </span>
                    </span>
                    <span className="font-bold tabular-nums">
                      {formatCurrency(line.value, locale)}
                    </span>
                  </li>
                ))}
                <li className="flex justify-between border-t border-slate-200 pt-1 font-extrabold">
                  <span>{t('totalDeductions')}</span>
                  <span className="tabular-nums">
                    {formatCurrency(
                      row.deductions + row.gosiEmployee,
                      locale
                    )}
                  </span>
                </li>
              </ul>
            </section>
          </div>

          <section className="mt-5 flex items-center justify-between rounded-xl bg-slate-100 px-4 py-3">
            <div>
              <p className="text-sm font-extrabold">{t('net')}</p>
              <p dir="rtl" className="text-xs font-bold text-slate-500">
                صافي الراتب
              </p>
            </div>
            <p className="text-xl font-extrabold tabular-nums">
              {formatCurrency(row.net, locale)}
            </p>
          </section>

          <footer className="mt-4 grid gap-1 text-[10px] text-slate-500 sm:grid-cols-2">
            <p>
              {t('workedDays', {
                worked: row.presentDays,
                absent: row.absentDays,
                overtime: row.overtimeHours,
              })}
            </p>
            <p className="sm:text-end">
              {t('statusLabel')}:{' '}
              <span className="font-bold">
                {t(`statuses.${row.status === 'none' ? 'draft' : row.status}`)}
              </span>
              {row.paidAt
                ? ` · ${t('paidOn', { date: formatDate(row.paidAt, locale) })}`
                : ''}
            </p>
            <p className="sm:col-span-2 sm:mt-3 border-t border-slate-200 pt-2">
              {t('generatedBy')}
            </p>
          </footer>
        </div>
      </div>
    </div>
  );
}
