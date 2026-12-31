'use client';

/**
 * Manager leave approvals (FR-5.2).
 * UUID ids only (FR-5.4 AC — enforced by
 * `decideLeave` server action and `isUuid`).
 *
 * The employee name is resolved from the company list rather than
 * showing a truncated UUID, and the queue can be narrowed by person,
 * status, leave type and date.
 */
import { useState } from 'react';
import { useRouter } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Hourglass,
  List,
  SearchX,
  XCircle,
} from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/EmptyState';
import { Avatar } from '@/components/shared/Avatar';
import {
  FilterBar,
  FilterField,
  SearchField,
} from '@/components/shared/FilterControls';
import { decideLeave } from '@/app/actions/leaves';
import { useDemo } from '@/lib/demo/context';
import { demoDecideLeave } from '@/lib/demo/store';
import { LeaveCalendar } from '@/components/leaves/LeaveCalendar';
import { formatDate, formatNumber } from '@/lib/dates';
import type { Employee, LeaveRequest } from '@/lib/supabase/types';

const TYPE_LABEL: Record<string, string> = {
  annual: 'annual',
  sick: 'sick',
  unpaid: 'unpaid',
  marriage: 'marriage',
  bereavement: 'bereavement',
  maternity: 'maternity',
  hajj: 'hajj',
  exam: 'exam',
  other: 'other',
};

const STATUS_OPTIONS = [
  'all',
  'pending',
  'approved',
  'rejected',
  'cancelled',
] as const;

const TYPE_OPTIONS = [
  'annual',
  'sick',
  'unpaid',
  'marriage',
  'bereavement',
  'maternity',
  'hajj',
  'exam',
  'other',
] as const;

type StatusFilter = (typeof STATUS_OPTIONS)[number];
type TypeFilter = 'all' | (typeof TYPE_OPTIONS)[number];
type SortOrder = 'newest' | 'oldest' | 'name';

export function ManagerLeavesView({
  mode,
  leaves,
  locale,
  employees = [],
}: {
  mode: 'demo' | 'live';
  leaves: LeaveRequest[];
  locale: string;
  employees?: Employee[];
}) {
  const t = useTranslations('leaves');
  const td = useTranslations('dashboard');
  const tt = useTranslations('toast');
  const tc = useTranslations('common');
  const router = useRouter();
  const { refreshDemo } = useDemo();
  const [note, setNote] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [sort, setSort] = useState<SortOrder>('newest');
  const [view, setView] = useState<'list' | 'calendar'>('list');

  async function handleDecide(id: string, approve: boolean) {
    setBusyId(id);
    try {
      const decisionNote = note[id]?.trim() || null;
      if (mode === 'demo') {
        demoDecideLeave(id, approve, decisionNote);
        refreshDemo();
      } else {
        await decideLeave(id, approve, decisionNote);
        router.refresh();
      }
      toast.success(tt('leaveDecided'));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  if (leaves.length === 0) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold text-ink">{t('title')}</h1>
        <EmptyState
          icon={CalendarClock}
          title={t('noLeaves')}
          hint={t('noLeavesHint')}
        />
      </div>
    );
  }

  const empById = new Map(employees.map((e) => [e.id, e]));
  const search = query.trim().toLowerCase();

  const visible = leaves
    .filter((leave) => {
      if (statusFilter !== 'all' && leave.status !== statusFilter) return false;
      if (typeFilter !== 'all' && leave.type !== typeFilter) return false;
      if (!search) return true;
      const employee = empById.get(leave.employee_id);
      return [
        employee?.full_name,
        t(TYPE_LABEL[leave.type] ?? 'other'),
        leave.reason,
        leave.decision_note,
      ].some((value) => (value ?? '').toLowerCase().includes(search));
    })
    .sort((a, b) => {
      if (sort === 'name') {
        return (empById.get(a.employee_id)?.full_name ?? '').localeCompare(
          empById.get(b.employee_id)?.full_name ?? ''
        );
      }
      const order = a.start_date.localeCompare(b.start_date);
      return sort === 'oldest' ? order : -order;
    });

  const pending = visible.filter((l) => l.status === 'pending');
  const decided = visible.filter((l) => l.status !== 'pending');

  function nameFor(leave: LeaveRequest): string {
    return (
      empById.get(leave.employee_id)?.full_name ??
      leave.employee_id.slice(0, 8) + '…'
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">
          {t('title')}
        </h1>
        <div className="flex items-center gap-2">
          <div className="flex rounded-2xl border border-line bg-surface p-1">
            <button
              type="button"
              onClick={() => setView('list')}
              className={`flex min-h-11 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                view === 'list'
                  ? 'bg-gradient-to-b from-brand-500 to-brand-600 text-on-primary'
                  : 'text-muted hover:bg-raised'
              }`}
              aria-pressed={view === 'list'}
            >
              <List className="h-3.5 w-3.5" />
              {t('list')}
            </button>
            <button
              type="button"
              onClick={() => setView('calendar')}
              className={`flex min-h-11 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                view === 'calendar'
                  ? 'bg-gradient-to-b from-brand-500 to-brand-600 text-on-primary'
                  : 'text-muted hover:bg-raised'
              }`}
              aria-pressed={view === 'calendar'}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              {t('calendar')}
            </button>
          </div>
          <p className="text-xs font-medium text-muted">
            {tc('showing', { shown: visible.length, total: leaves.length })}
          </p>
        </div>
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
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status === 'all' ? tc('allStatuses') : t(status)}
              </option>
            ))}
          </Select>
        </FilterField>
        <FilterField label={t('type')}>
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
          >
            <option value="all">{tc('allTypes')}</option>
            {TYPE_OPTIONS.map((type) => (
              <option key={type} value={type}>
                {t(type)}
              </option>
            ))}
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

      {view === 'calendar' ? (
        <LeaveCalendar
          leaves={visible}
          employees={employees}
          locale={locale}
        />
      ) : (
        <>
      {visible.length === 0 ? (
        <EmptyState icon={SearchX} title={tc('noMatches')} />
      ) : null}

      {pending.length > 0 ? (
        <div className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-muted">
            <Hourglass className="h-4 w-4 text-note-ink" />
            {td('pendingLeaves')} ({formatNumber(pending.length, locale)})
          </h2>
          {pending.map((leave) => {
            const employee = empById.get(leave.employee_id);
            return (
              <Card key={leave.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      src={employee?.avatar_url ?? null}
                      name={employee?.full_name ?? ''}
                      id={leave.employee_id}
                      size="sm"
                    />
                    <div>
                      <p className="text-sm font-bold text-ink">
                        {nameFor(leave)}
                      </p>
                      <p className="text-13 text-muted">
                        {formatDate(leave.start_date, locale)} –{' '}
                        {formatDate(leave.end_date, locale)}
                      </p>
                      <p className="mt-0.5 text-13 font-semibold text-muted">
                        {t(TYPE_LABEL[leave.type] ?? 'other')} ·{' '}
                        {t('daysCount', { count: leave.days })}
                      </p>
                    </div>
                  </div>
                  <Badge variant="warning">{t('pending')}</Badge>
                </div>
                {leave.reason ? (
                  <p className="mt-2 rounded-xl bg-raised px-3 py-2 text-13 text-muted">
                    {leave.reason}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Input
                    value={note[leave.id] ?? ''}
                    onChange={(e) =>
                      setNote((n) => ({ ...n, [leave.id]: e.target.value }))
                    }
                    placeholder={td('decisionNote')}
                    className="min-w-40 flex-1"
                  />
                  <Button
                    size="sm"
                    disabled={busyId === leave.id}
                    onClick={() => void handleDecide(leave.id, true)}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {td('approve')}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busyId === leave.id}
                    onClick={() => void handleDecide(leave.id, false)}
                  >
                    <XCircle className="h-4 w-4" />
                    {td('reject')}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      ) : null}

      {decided.length > 0 ? (
        <Card className="p-0">
          <CardHeader className="p-5 pb-3">
            <CardTitle>{t('title')}</CardTitle>
          </CardHeader>
          <ul className="divide-y divide-rule">
            {decided.map((leave) => {
              const employee = empById.get(leave.employee_id);
              return (
                <li
                  key={leave.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      src={employee?.avatar_url ?? null}
                      name={employee?.full_name ?? ''}
                      id={leave.employee_id}
                      size="sm"
                    />
                    <div>
                      <p className="text-sm font-bold text-ink">
                        {nameFor(leave)}
                      </p>
                      <p className="text-13 font-semibold text-muted">
                        {formatDate(leave.start_date, locale)} –{' '}
                        {formatDate(leave.end_date, locale)}
                      </p>
                      <p className="text-13 font-semibold text-muted">
                        {t(TYPE_LABEL[leave.type] ?? 'other')} ·{' '}
                        {t('daysCount', { count: leave.days })}
                        {leave.decision_note
                          ? ` · ${leave.decision_note}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant={
                      leave.status === 'approved'
                        ? 'success'
                        : leave.status === 'rejected'
                          ? 'danger'
                          : 'default'
                    }
                  >
                    {t(leave.status)}
                  </Badge>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
        </>
      )}
    </div>
  );
}
