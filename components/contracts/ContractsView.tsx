'use client';

/**
 * Contracts list with add/edit (FR-8.1, FR-8.3).
 *
 * "Expiring" is derived from the dates rather than trusted from
 * the stored status, so a contract that quietly lapsed still shows
 * up as expired instead of sitting there as "active" forever
 * because nothing ran a nightly job.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { FileText, Pencil, Plus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import { Avatar } from '@/components/shared/Avatar';
import { ContractFormDialog } from '@/components/contracts/ContractFormDialog';
import { useDemo } from '@/lib/demo/context';
import { derivedStatus, probationEndDate } from '@/lib/contracts/rules';
import { formatDate, todayInZone } from '@/lib/dates';
import type { Contract, Employee } from '@/lib/supabase/types';

const STATUS_VARIANT: Record<string, 'success' | 'warning' | 'danger' | 'default'> =
  {
    active: 'success',
    expiring: 'warning',
    expired: 'danger',
    terminated: 'default',
  };

export function ContractsView({
  mode,
  serverContracts,
  locale,
  serverEmployees = [],
}: {
  mode: 'demo' | 'live';
  serverContracts: Contract[];
  locale: string;
  serverEmployees?: Employee[];
}) {
  const t = useTranslations('contracts');
  const { demo } = useDemo();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const contracts = mode === 'demo' && demo ? demo.contracts : serverContracts;
  const employees = mode === 'demo' && demo ? demo.employees : serverEmployees;

  const empById = new Map(employees.map((e) => [e.id, e]));
  const today = todayInZone();
  const editing = contracts.find((c) => c.id === editingId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900">
          {t('title')}
        </h1>
        <Button onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" />
          {t('addContract')}
        </Button>
      </div>

      {contracts.length === 0 ? (
        <EmptyState icon={FileText} title={t('noContracts')} />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-slate-100">
            {contracts.map((c) => {
              const employee = empById.get(c.employee_id);
              const status = derivedStatus(c, today);
              const probationEnd = probationEndDate(c);
              const probationLeft =
                probationEnd === null
                  ? null
                  : Math.round(
                      (Date.parse(`${probationEnd}T00:00:00Z`) -
                        Date.parse(`${today}T00:00:00Z`)) /
                        86_400_000
                    );

              return (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      src={employee?.avatar_url ?? null}
                      name={employee?.full_name ?? ''}
                      id={c.employee_id}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-800">
                        {employee?.full_name ??
                          c.employee_id.slice(0, 8) + '…'}
                      </p>
                      <p className="truncate text-[11px] font-semibold text-slate-400">
                        {t(c.type)} · {t('startDate')}:{' '}
                        {formatDate(c.start_date, locale)}
                        {c.end_date
                          ? ` · ${t('endDate')}: ${formatDate(c.end_date, locale)}`
                          : ''}
                      </p>
                      {probationLeft !== null && probationLeft >= 0 ? (
                        <p className="truncate text-[11px] font-semibold text-slate-400">
                          {t('probationEnds', {
                            date: formatDate(probationEnd, locale),
                            days: probationLeft,
                          })}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant={STATUS_VARIANT[status] ?? 'default'}>
                      {t(`statuses.${status}`)}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => setEditingId(c.id)}
                      aria-label={t('editContract')}
                      title={t('editContract')}
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <ContractFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        mode={mode}
        contract={null}
        employees={employees}
      />

      {editing ? (
        <ContractFormDialog
          open
          onClose={() => setEditingId(null)}
          mode={mode}
          contract={editing}
          employees={employees}
        />
      ) : null}
    </div>
  );
}