'use client';

/**
 * Contracts list with expiring indicators
 * (FR-8.1, FR-8.2 display — the renewal cron
 * itself is Phase 3).
 */
import { useTranslations } from 'next-intl';
import { FileText } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import { daysBetween, formatDate } from '@/lib/dates';
import type { Contract, Employee } from '@/lib/supabase/types';

export function ContractsView({
  contracts,
  locale,
  employees,
}: {
  contracts: Contract[];
  locale: string;
  employees?: Employee[];
}) {
  const t = useTranslations('contracts');

  if (contracts.length === 0) {
    return (
      <EmptyState icon={FileText} title={t('noContracts')} />
    );
  }

  const empById = new Map((employees ?? []).map((e) => [e.id, e]));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-slate-900">
        {t('title')}
      </h1>
      <Card className="p-0">
        <ul className="divide-y divide-slate-100">
          {contracts.map((c) => {
            const daysLeft = c.end_date
              ? daysBetween(
                  new Date().toISOString().slice(0, 10),
                  c.end_date
                )
              : null;
            return (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    {empById.get(c.employee_id)?.full_name ??
                      c.employee_id.slice(0, 8) + '…'}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-400">
                    {t(`type.${c.type}`)} · {t('startDate')}:{' '}
                    {formatDate(c.start_date, locale)}
                    {c.end_date
                      ? ` · ${t('endDate')}: ${formatDate(c.end_date, locale)}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {daysLeft !== null && daysLeft <= 90 ? (
                    <Badge variant="warning">
                      {t('expiringIn', { days: Math.max(0, daysLeft) })}
                    </Badge>
                  ) : null}
                  <Badge
                    variant={
                      c.status === 'active'
                        ? 'success'
                        : c.status === 'expired'
                          ? 'danger'
                          : 'default'
                    }
                  >
                    {c.status}
                  </Badge>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
