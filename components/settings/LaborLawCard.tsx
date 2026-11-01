'use client';

/**
 * Read-only summary of the labor-law defaults used by payroll,
 * leave and contracts. Values come from `lib/labor-law/config.ts`;
 * changing the config changes this card too.
 */
import { useTranslations } from 'next-intl';
import { Scale } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { LABOR_LAW } from '@/lib/labor-law';

export function LaborLawCard() {
  const t = useTranslations('laborLaw');

  const sick = LABOR_LAW.sickLeaveTiers
    .map((tier) => `${tier.days}d @ ${Math.round(tier.payRate * 100)}%`)
    .join(' → ');

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-brand-500" />
          {t('title')}
        </CardTitle>
        <Badge variant="default">{t('defaults')}</Badge>
      </CardHeader>

      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {t('workingHours')}
          </dt>
          <dd className="text-sm font-semibold text-slate-700">
            {t('workingHoursValue', {
              day: LABOR_LAW.workingHoursPerDay,
              week: LABOR_LAW.workingHoursPerWeek,
            })}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {t('ramadan')}
          </dt>
          <dd className="text-sm font-semibold text-slate-700">
            {t('ramadanValue', {
              day: LABOR_LAW.ramadanHoursPerDay,
              week: LABOR_LAW.ramadanHoursPerWeek,
            })}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {t('annual')}
          </dt>
          <dd className="text-sm font-semibold text-slate-700">
            {t('annualValue', {
              base: LABOR_LAW.annualLeaveDays,
              senior: LABOR_LAW.seniorAnnualLeaveDays,
              years: LABOR_LAW.seniorLeaveAfterYears,
            })}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {t('sick')}
          </dt>
          <dd className="text-sm font-semibold text-slate-700" dir="ltr">
            {sick}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {t('overtime')}
          </dt>
          <dd className="text-sm font-semibold text-slate-700">
            {t('overtimeValue', {
              rate: Math.round(LABOR_LAW.overtimeMultiplier * 100),
            })}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {t('probation')}
          </dt>
          <dd className="text-sm font-semibold text-slate-700">
            {t('probationValue', {
              min: LABOR_LAW.probationMaxDays,
              max: LABOR_LAW.probationExtendedMaxDays,
            })}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {t('notice')}
          </dt>
          <dd className="text-sm font-semibold text-slate-700">
            {t('noticeValue', {
              employer: LABOR_LAW.noticeDaysEmployer,
              employee: LABOR_LAW.noticeDaysEmployee,
            })}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {t('endOfService')}
          </dt>
          <dd className="text-sm font-semibold text-slate-700">
            {t('endOfServiceValue')}
          </dd>
        </div>
      </dl>

      <p className="mt-4 rounded-2xl bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
        {t('disclaimer')}
      </p>
    </Card>
  );
}
