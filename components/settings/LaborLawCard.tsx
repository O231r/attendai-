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
    .map((tier) =>
      t('sickTier', {
        days: tier.days,
        rate: Math.round(tier.payRate * 100),
      })
    )
    .join(' · ');

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-brand-500" />
          {t('title')}
        </CardTitle>
        <Badge variant="default">{t('defaults')}</Badge>
      </CardHeader>

      <dl className="panel grid gap-px overflow-hidden bg-line sm:grid-cols-2">
        <div className="bg-surface px-4 py-3.5">
          <dt className="text-xs font-semibold text-muted">
            {t('workingHours')}
          </dt>
          <dd className="mt-1 text-sm font-semibold text-ink">
            {t('workingHoursValue', {
              day: LABOR_LAW.workingHoursPerDay,
              week: LABOR_LAW.workingHoursPerWeek,
            })}
          </dd>
        </div>
        <div className="bg-surface px-4 py-3.5">
          <dt className="text-xs font-semibold text-muted">
            {t('ramadan')}
          </dt>
          <dd className="mt-1 text-sm font-semibold text-ink">
            {t('ramadanValue', {
              day: LABOR_LAW.ramadanHoursPerDay,
              week: LABOR_LAW.ramadanHoursPerWeek,
            })}
          </dd>
        </div>
        <div className="bg-surface px-4 py-3.5">
          <dt className="text-xs font-semibold text-muted">
            {t('annual')}
          </dt>
          <dd className="mt-1 text-sm font-semibold text-ink">
            {t('annualValue', {
              base: LABOR_LAW.annualLeaveDays,
              senior: LABOR_LAW.seniorAnnualLeaveDays,
              years: LABOR_LAW.seniorLeaveAfterYears,
            })}
          </dd>
        </div>
        <div className="bg-surface px-4 py-3.5">
          <dt className="text-xs font-semibold text-muted">
            {t('sick')}
          </dt>
          <dd className="mt-1 text-sm font-semibold text-ink">
            {sick}
          </dd>
        </div>
        <div className="bg-surface px-4 py-3.5">
          <dt className="text-xs font-semibold text-muted">
            {t('overtime')}
          </dt>
          <dd className="mt-1 text-sm font-semibold text-ink">
            {t('overtimeValue', {
              rate: Math.round(LABOR_LAW.overtimeMultiplier * 100),
            })}
          </dd>
        </div>
        <div className="bg-surface px-4 py-3.5">
          <dt className="text-xs font-semibold text-muted">
            {t('probation')}
          </dt>
          <dd className="mt-1 text-sm font-semibold text-ink">
            {t('probationValue', {
              min: LABOR_LAW.probationMaxDays,
              max: LABOR_LAW.probationExtendedMaxDays,
            })}
          </dd>
        </div>
        <div className="bg-surface px-4 py-3.5">
          <dt className="text-xs font-semibold text-muted">
            {t('notice')}
          </dt>
          <dd className="mt-1 text-sm font-semibold text-ink">
            {t('noticeValue', {
              employer: LABOR_LAW.noticeDaysEmployer,
              employee: LABOR_LAW.noticeDaysEmployee,
            })}
          </dd>
        </div>
        <div className="bg-surface px-4 py-3.5">
          <dt className="text-xs font-semibold text-muted">
            {t('endOfService')}
          </dt>
          <dd className="mt-1 text-sm font-semibold text-ink">
            {t('endOfServiceValue')}
          </dd>
        </div>
      </dl>

      <p className="mt-4 rounded-2xl bg-note-bg px-3 py-2 text-xs leading-relaxed text-note-ink">
        {t('disclaimer')}
      </p>
    </Card>
  );
}
