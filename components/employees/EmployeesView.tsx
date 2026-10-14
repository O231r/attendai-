'use client';

/**
 * Employees list with search & filters
 * (FR-7.1 list + FR-7.3 search/filter;
 * full CRUD is Phase 3).
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Search, UsersRound } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import { formatDate } from '@/lib/dates';
import type { Employee } from '@/lib/supabase/types';

const ROLE_VARIANT: Record<string, 'info' | 'success' | 'default'> = {
  owner: 'success',
  manager: 'info',
  employee: 'default',
};

export function EmployeesView({
  employees,
  locale,
}: {
  employees: Employee[];
  locale: string;
}) {
  const t = useTranslations('employees');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'inactive' | 'terminated'
  >('all');

  const filtered = employees.filter((e) => {
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      (e.full_name ?? '').toLowerCase().includes(q) ||
      (e.email ?? '').toLowerCase().includes(q) ||
      (e.department ?? '').toLowerCase().includes(q);
    const matchesStatus =
      statusFilter === 'all' || e.status === statusFilter;
    return matchesQuery && matchesStatus;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900">
          {t('title')}
        </h1>
        <p className="text-xs font-bold text-slate-400">
          {employees.length} {t('title')}
        </p>
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="ps-10"
          />
        </div>
        <div className="flex gap-1">
          {(['all', 'active', 'inactive', 'terminated'] as const).map(
            (s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  statusFilter === s
                    ? 'bg-brand-600 text-white'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
              >
                {s === 'all'
                  ? t('status')
                  : t(`status.${s}`)}
              </button>
            )
          )}
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState icon={UsersRound} title={t('noEmployees')} />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-slate-100">
            {filtered.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-100 to-cyan-100 text-sm font-extrabold text-brand-700">
                    {(e.full_name ?? '?').slice(0, 1)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-800">
                      {e.full_name ?? '—'}
                    </p>
                    <p className="truncate text-[11px] font-semibold text-slate-400">
                      {e.position ?? '—'} · {e.department ?? '—'}
                    </p>
                    <p
                      className="truncate text-[11px] font-semibold text-slate-400"
                      dir="ltr"
                    >
                      {e.email ?? ''}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={ROLE_VARIANT[e.role] ?? 'default'}>
                    {e.role}
                  </Badge>
                  <Badge
                    variant={
                      e.status === 'active'
                        ? 'success'
                        : e.status === 'inactive'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {t(`status.${e.status}`)}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-[11px] text-slate-400">
        {t('hireDate')}:{' '}
        {filtered[0]?.hire_date
          ? formatDate(filtered[0].hire_date, locale)
          : '—'}
      </p>
    </div>
  );
}
