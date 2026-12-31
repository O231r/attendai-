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
import { useLocale, useTranslations } from 'next-intl';
import { MoreHorizontal, SearchX, UserPlus, UsersRound } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/EmptyState';
import { Avatar } from '@/components/shared/Avatar';
import {
  FilterField,
  SearchField,
} from '@/components/shared/FilterControls';
import { EmployeeFormDialog } from '@/components/employees/EmployeeFormDialog';
import { EmployeeProfileDialog } from '@/components/employees/EmployeeProfileDialog';
import { formatNumber } from '@/lib/dates';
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
  viewerId,
}: {
  employees: Employee[];
  mode: 'demo' | 'live';
  viewerRole: Role;
  /** Signed-in person's id (live). Demo mode resolves it from
   *  the store. Used to hide self-delete/self-terminate. */
  viewerId?: string;
}) {
  const t = useTranslations('employees');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { demo } = useDemo();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'inactive' | 'terminated'
  >('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [sort, setSort] = useState<
    'name' | 'nameDesc' | 'hireNewest' | 'hireOldest'
  >('name');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const canManage = viewerRole === 'owner' || viewerRole === 'manager';
  const effectiveViewerId =
    mode === 'demo' ? (demo?.profile.id ?? viewerId) : viewerId;

  // The store is the source of truth in Demo Mode, so edits show up
  // without a page reload.
  const list = mode === 'demo' && demo ? demo.employees : employees;

  const takenEmails = useMemo(
    () => list.map((e) => (e.email ?? '').toLowerCase()).filter(Boolean),
    [list]
  );

  const departments = useMemo(
    () =>
      Array.from(
        new Set(
          list
            .map((e) => e.department)
            .filter((d): d is string => Boolean(d))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [list]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list
      .filter((e) => {
        const matchesQuery =
          !q ||
          (e.full_name ?? '').toLowerCase().includes(q) ||
          (e.full_name_ar ?? '').includes(query.trim()) ||
          (e.email ?? '').toLowerCase().includes(q) ||
          (e.department ?? '').toLowerCase().includes(q);
        const matchesStatus =
          statusFilter === 'all' || e.status === statusFilter;
        const matchesDepartment =
          departmentFilter === 'all' || e.department === departmentFilter;
        const matchesRole =
          roleFilter === 'all' || e.role === roleFilter;
        return (
          matchesQuery && matchesStatus && matchesDepartment && matchesRole
        );
      })
      .sort((a, b) => {
        if (sort === 'nameDesc') {
          return (b.full_name ?? '').localeCompare(a.full_name ?? '');
        }
        if (sort === 'hireNewest' || sort === 'hireOldest') {
          const aDate = a.hire_date ?? '';
          const bDate = b.hire_date ?? '';
          if (!aDate || !bDate) {
            return aDate ? -1 : bDate ? 1 : 0;
          }
          return sort === 'hireNewest'
            ? bDate.localeCompare(aDate)
            : aDate.localeCompare(bDate);
        }
        return (a.full_name ?? '').localeCompare(b.full_name ?? '');
      });
  }, [
    list,
    query,
    statusFilter,
    departmentFilter,
    roleFilter,
    sort,
  ]);

  const openEmployee = list.find((e) => e.id === openId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">
          {t('title')}
        </h1>
        <div className="flex items-center gap-3">
          <p className="text-xs font-medium text-muted">
            {formatNumber(list.length, locale)} {t('countSuffix')}
          </p>
          {canManage ? (
            <Button onClick={() => setAdding(true)}>
              <UserPlus className="h-4 w-4" />
              {t('addEmployee')}
            </Button>
          ) : null}
        </div>
      </div>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={t('searchPlaceholder')}
          />
          <div className="flex flex-wrap gap-1">
            {(['all', 'active', 'inactive', 'terminated'] as const).map(
              (s) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  aria-pressed={statusFilter === s}
                  className={`inline-flex min-h-11 items-center justify-center rounded-full px-3 py-1.5 text-xs font-bold transition active:scale-[0.98] ${
                    statusFilter === s
                      ? 'bg-gradient-to-b from-brand-500 to-brand-600 text-on-primary'
                      : 'bg-raised text-ink hover:bg-line'
                  }`}
                >
                  {s === 'all' ? tc('allStatuses') : t(s)}
                </button>
              )
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <FilterField label={t('department')}>
            <Select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
            >
              <option value="all">{tc('allDepartments')}</option>
              {departments.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label={t('role')}>
            <Select
              value={roleFilter}
              onChange={(e) =>
                setRoleFilter(e.target.value as 'all' | Role)
              }
            >
              <option value="all">{tc('allRoles')}</option>
              <option value="owner">{t('roles.owner')}</option>
              <option value="manager">{t('roles.manager')}</option>
              <option value="employee">{t('roles.employee')}</option>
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
                    | 'hireNewest'
                    | 'hireOldest'
                )
              }
            >
              <option value="name">{tc('sortNameAsc')}</option>
              <option value="nameDesc">{tc('sortNameDesc')}</option>
              <option value="hireNewest">{tc('sortNewest')}</option>
              <option value="hireOldest">{tc('sortOldest')}</option>
            </Select>
          </FilterField>
          <p className="ms-auto pb-2 text-xs font-semibold text-muted">
            {tc('showing', {
              shown: filtered.length,
              total: list.length,
            })}
          </p>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={list.length === 0 ? UsersRound : SearchX}
          title={list.length === 0 ? t('noEmployees') : tc('noMatches')}
        />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-rule">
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
                    <p className="truncate text-sm font-bold text-ink">
                      {e.full_name ?? '—'}
                    </p>
                    <p className="text-13 font-semibold text-muted">
                      {[e.position, e.department].filter(Boolean).join(' · ') ||
                        '—'}
                    </p>
                    <p
                      className="break-all text-13 font-semibold text-muted"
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
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink"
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
        viewerId={effectiveViewerId}
      />

      <EmployeeProfileDialog
        employee={openEmployee}
        onClose={() => setOpenId(null)}
        mode={mode}
        viewerRole={viewerRole}
        viewerId={effectiveViewerId}
        takenEmails={takenEmails}
      />
    </div>
  );
}