'use client';

/**
 * Employees list with search & filters (FR-7.1, FR-7.3), plus
 * adding a person and granting them access (FR-1.4).
 *
 * Every row opens a profile sheet: photo, full record, and the
 * controls to change role and status. The manager does not have to
 * go hunting through separate screens.
 */
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MoreHorizontal, Search, UserPlus, UsersRound } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import { Avatar } from '@/components/shared/Avatar';
import { EmployeeFormDialog } from '@/components/employees/EmployeeFormDialog';
import { EmployeeProfileDialog } from '@/components/employees/EmployeeProfileDialog';
import { useDemo } from '@/lib/demo/context';
import type { Employee } from '@/lib/supabase/types';

const ROLE_VARIANT: Record<string, 'info' | 'success' | 'default'> = {
  owner: 'success',
  manager: 'info',
  employee: 'default',
};

type Role = 'owner' | 'manager' | 'employee';

export function EmployeesView({
  employees,
  mode,
  viewerRole,
}: {
  employees: Employee[];
  mode: 'demo' | 'live';
  viewerRole: Role;
}) {
  const t = useTranslations('employees');
  const { demo } = useDemo();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'inactive' | 'terminated'
  >('all');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const canManage = viewerRole === 'owner' || viewerRole === 'manager';

  // The store is the source of truth in Demo Mode, so edits show up
  // without a page reload.
  const list = mode === 'demo' && demo ? demo.employees : employees;

  const takenEmails = useMemo(
    () => list.map((e) => (e.email ?? '').toLowerCase()).filter(Boolean),
    [list]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.filter((e) => {
      const matchesQuery =
        !q ||
        (e.full_name ?? '').toLowerCase().includes(q) ||
        (e.full_name_ar ?? '').includes(query.trim()) ||
        (e.email ?? '').toLowerCase().includes(q) ||
        (e.department ?? '').toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === 'all' || e.status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [list, query, statusFilter]);

  const openEmployee = list.find((e) => e.id === openId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900">
          {t('title')}
        </h1>
        <div className="flex items-center gap-3">
          <p className="text-xs font-bold text-slate-400">
            {list.length} {t('countSuffix')}
          </p>
          {canManage ? (
            <Button onClick={() => setAdding(true)}>
              <UserPlus className="h-4 w-4" />
              {t('addEmployee')}
            </Button>
          ) : null}
        </div>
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
                {s === 'all' ? t('status') : t(s)}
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
                  <Avatar
                    src={e.avatar_url ?? null}
                    name={e.full_name ?? ''}
                    id={e.id}
                    size="md"
                  />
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
                    {t(`roles.${e.role}`)}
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
                    {t(e.status)}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => setOpenId(e.id)}
                    aria-label={t('viewProfile')}
                    title={t('viewProfile')}
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <EmployeeFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        mode={mode}
        employee={null}
        takenEmails={takenEmails}
        viewerRole={viewerRole}
      />

      <EmployeeProfileDialog
        employee={openEmployee}
        onClose={() => setOpenId(null)}
        mode={mode}
        viewerRole={viewerRole}
        takenEmails={takenEmails}
      />
    </div>
  );
}