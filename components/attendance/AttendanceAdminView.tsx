'use client';

/**
 * Manager view of today's attendance (FR-6.2), with search, status,
 * method and ordering controls so a manager can find one person in a
 * full company list.
 */
import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ClipboardList, SearchX } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/EmptyState';
import {
  FilterBar,
  FilterField,
  SearchField,
} from '@/components/shared/FilterControls';
import {
  createClient,
  isSupabaseConfigured,
} from '@/lib/supabase/client';
import { useRouter } from '@/lib/navigation';
import { useLiveAttendance } from '@/lib/realtime/useLiveAttendance';
import { formatTime } from '@/lib/dates';
import { useHourCycle } from '@/lib/timeFormat';
import type { AttendanceLog, Employee } from '@/lib/supabase/types';

type StatusFilter =
  | 'all'
  | 'present'
  | 'late'
  | 'leave'
  | 'absent'
  | 'holiday';
type MethodFilter = 'all' | 'gps' | 'qr' | 'biometric' | 'manual';
type SortOrder = 'newest' | 'oldest' | 'name';

export function AttendanceAdminView({
  logs,
  employees,
  locale,
}: {
  logs: (AttendanceLog & { employee?: Employee | null })[];
  employees: Employee[];
  locale: string;
}) {
  const t = useTranslations('attendance');
  const tc = useTranslations('common');
  const hourCycle = useHourCycle();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [methodFilter, setMethodFilter] = useState<MethodFilter>('all');
  const [sort, setSort] = useState<SortOrder>('newest');

  // Live Mode: a check-in, leave or assignment change refreshes
  // this screen by itself (the hook subscribes to the watched
  // tables and asks for a router refresh) instead of waiting
  // for a manual reload. Demo Mode never renders this view.
  const router = useRouter();
  // Created here, never passed from the server page: a
  // SupabaseClient handed through RSC props overflows the
  // serializer stack (RangeError) on its circular references.
  const supabase = useMemo(() => {
    if (!isSupabaseConfigured()) return null;
    try {
      return createClient();
    } catch {
      return null;
    }
  }, []);
  useLiveAttendance({
    mode: 'live',
    client: supabase,
    onChange: useCallback(() => router.refresh(), [router]),
  });

  if (logs.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-ink">{t('title')}</h1>
        <EmptyState
          icon={ClipboardList}
          title={t('noRecords')}
          hint={t('noRecordsHint')}
        />
      </div>
    );
  }

  const empById = new Map(employees.map((e) => [e.id, e]));
  const search = query.trim().toLowerCase();

  const visible = logs
    .map((log) => ({
      log,
      employee: log.employee ?? empById.get(log.employee_id) ?? null,
    }))
    .filter(({ log, employee }) => {
      const status = log.status ?? 'present';
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      const method = log.method ?? 'manual';
      if (methodFilter !== 'all' && method !== methodFilter) return false;
      if (!search) return true;
      return (
        (employee?.full_name ?? '').toLowerCase().includes(search) ||
        (employee?.email ?? '').toLowerCase().includes(search)
      );
    })
    .sort((a, b) => {
      if (sort === 'name') {
        return (a.employee?.full_name ?? '').localeCompare(
          b.employee?.full_name ?? ''
        );
      }
      const order = (a.log.check_in_at ?? '').localeCompare(
        b.log.check_in_at ?? ''
      );
      return sort === 'oldest' ? order : -order;
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">
          {t('title')}
        </h1>
        <p className="text-xs font-medium text-muted">
          {tc('showing', { shown: visible.length, total: logs.length })}
        </p>
      </div>

      <FilterBar>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={tc('searchEmployees')}
        />
        <FilterField label={t('status')}>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          >
            <option value="all">{tc('allStatuses')}</option>
            <option value="present">{t('present')}</option>
            <option value="late">{t('late')}</option>
            <option value="leave">{t('leave')}</option>
            <option value="absent">{t('absent')}</option>
            <option value="holiday">{t('holiday')}</option>
          </Select>
        </FilterField>
        <FilterField label={t('method')}>
          <Select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as MethodFilter)}
          >
            <option value="all">{tc('allMethods')}</option>
            <option value="gps">{t('gps')}</option>
            <option value="qr">{t('qr')}</option>
            <option value="biometric">{t('biometric')}</option>
            <option value="manual">{t('manual')}</option>
          </Select>
        </FilterField>
        <FilterField label={tc('sortBy')}>
          <Select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortOrder)}
          >
            <option value="newest">{tc('sortNewest')}</option>
            <option value="oldest">{tc('sortOldest')}</option>
            <option value="name">{tc('sortNameAsc')}</option>
          </Select>
        </FilterField>
      </FilterBar>

      {visible.length === 0 ? (
        <EmptyState icon={SearchX} title={tc('noMatches')} />
      ) : (
        <Card className="p-0">
          <CardHeader className="p-5 pb-3">
            <CardTitle>{t('history')}</CardTitle>
          </CardHeader>
          <ul className="divide-y divide-rule">
            {visible.map(({ log, employee }) => (
              <li
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div>
                  <p className="text-sm font-bold text-ink">
                    {employee?.full_name ?? '—'}
                  </p>
                  <p className="text-13 font-semibold text-muted">
                    {t('checkIn')}: {formatTime(log.check_in_at, locale, undefined, hourCycle)} ·{' '}
                    {t('checkOut')}: {formatTime(log.check_out_at, locale, undefined, hourCycle)}
                    {log.method ? ` · ${t(log.method)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {(log.late_minutes ?? 0) > 0 ? (
                    <Badge variant="warning">{t('lateMinutes', { minutes: log.late_minutes ?? 0 })}</Badge>
                  ) : null}
                  <Badge
                    variant={
                      log.status === 'late'
                        ? 'warning'
                        : log.status === 'leave'
                          ? 'info'
                          : 'success'
                    }
                  >
                    {t(log.status ?? 'present')}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
