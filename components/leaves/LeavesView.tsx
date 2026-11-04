'use client';

/**
 * Leave requests (FR-5.1, FR-5.3 balance display).
 * Live Mode writes through the server action;
 * Demo Mode writes to the local store.
 */
import { useState, type FormEvent } from 'react';
import { useRouter } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { CalendarClock, Info, Send } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import { requestLeave } from '@/app/actions/leaves';
import { useDemo } from '@/lib/demo/context';
import { demoRequestLeave } from '@/lib/demo/store';
import { validateLeaveRequest } from '@/lib/leave/rules';
import { annualLeaveEntitlement, LABOR_LAW } from '@/lib/labor-law';
import { daysBetween, formatDate, todayInZone } from '@/lib/dates';
import type { LeaveRequest } from '@/lib/supabase/types';

const TYPE_BADGE: Record<string, 'info' | 'success' | 'warning' | 'danger' | 'default'> = {
  annual: 'info',
  sick: 'warning',
  unpaid: 'danger',
  marriage: 'success',
  bereavement: 'default',
  maternity: 'success',
  hajj: 'success',
  exam: 'default',
  other: 'default',
};

const LEAVE_TYPES: LeaveRequest['type'][] = [
  'annual',
  'sick',
  'unpaid',
  'marriage',
  'bereavement',
  'maternity',
  'hajj',
  'exam',
  'other',
];

const LEAVE_ERROR_KEYS: Record<string, string> = {
  leave_overlap: 'leave_overlap',
  insufficient_balance: 'insufficient_balance',
  invalid_dates: 'invalid_days',
  invalid_days: 'invalid_days',
  sick_entitlement_exceeded: 'sick_entitlement_exceeded',
};

export function LeavesView({
  mode,
  leaves,
  locale,
  balance,
  employeeId,
  hireDate,
}: {
  mode: 'demo' | 'live';
  leaves: LeaveRequest[];
  locale: string;
  balance?: number | null;
  employeeId?: string;
  hireDate?: string | null;
}) {
  const t = useTranslations('leaves');
  const tc = useTranslations('common');
  const te = useTranslations('errors');
  const router = useRouter();
  const { demo, refreshDemo } = useDemo();

  const [type, setType] = useState<LeaveRequest['type']>('annual');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const effectiveBalance =
    balance ?? (mode === 'demo' ? demo?.profile.leave_balance ?? 21 : null);

  const days =
    startDate && endDate
      ? Math.max(0, daysBetween(startDate, endDate) + 1)
      : 0;
  const entitlement = annualLeaveEntitlement(
    hireDate ?? demo?.profile.hire_date,
    todayInZone()
  );

  function showLeaveError(err: unknown) {
    const code = err instanceof Error ? err.message : 'unexpected';
    const key = LEAVE_ERROR_KEYS[code];
    toast.error(key ? te(key as never) : te('unexpected'));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!startDate || !endDate) {
      toast.error(t('startDate'));
      return;
    }
    if (days <= 0) {
      toast.error(t('startDate'));
      return;
    }
    if (
      type === 'annual' &&
      effectiveBalance != null &&
      days > effectiveBalance
    ) {
      toast.error(t('insufficientBalance'));
      return;
    }
    const targetEmployeeId = employeeId ?? demo?.profile.id;
    if (targetEmployeeId) {
      const validation = validateLeaveRequest({
        employeeId: targetEmployeeId,
        type,
        startDate,
        endDate,
        days,
        balance: type === 'annual' ? effectiveBalance : null,
        leaves,
      });
      if (!validation.ok) {
        showLeaveError(new Error(validation.problems[0]));
        return;
      }
    }
    setBusy(true);
    try {
      if (mode === 'demo') {
        demoRequestLeave({
          type,
          start_date: startDate,
          end_date: endDate,
          days,
          reason: reason || null,
        });
        refreshDemo();
      } else {
        await requestLeave({
          type,
          start_date: startDate,
          end_date: endDate,
          days,
          reason: reason || null,
        });
        router.refresh();
      }
      toast.success(t('submitted'));
      setReason('');
      setStartDate('');
      setEndDate('');
    } catch (err) {
      showLeaveError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-ink">
        {t('title')}
      </h1>

      <Card className="p-6">
        <CardHeader className="p-0 pb-4">
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-brand-500" />
            {t('requestLeave')}
          </CardTitle>
        </CardHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="leaveType">{t('type')}</Label>
              <select
                id="leaveType"
                className="field"
                value={type}
                onChange={(e) =>
                  setType(e.target.value as LeaveRequest['type'])
                }
              >
                {LEAVE_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>{t('balance')}</Label>
              <div className="field flex flex-col items-start justify-center text-sm font-bold text-ink">
                <span>
                  {effectiveBalance != null
                    ? t('daysCount', { count: effectiveBalance })
                    : '—'}
                </span>
                <span className="text-xs font-medium text-muted">
                  {t('entitlementThisYear', { days: entitlement })}
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="startDate">{t('startDate')}</Label>
              <Input
                id="startDate"
                type="date"
                dir="ltr"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="endDate">{t('endDate')}</Label>
              <Input
                id="endDate"
                type="date"
                dir="ltr"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reason">
              {t('reason')}{' '}
              <span className="font-normal text-muted">
                ({tc('optional')})
              </span>
            </Label>
            <Input
              id="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-muted">
              {t('daysCount', { count: days })}
            </p>
            <Button type="submit" disabled={busy}>
              <Send className="h-4 w-4" />
              {busy ? '…' : t('submit')}
            </Button>
          </div>
          {type === 'sick' && (
            <div className="flex items-start gap-2 rounded-2xl bg-note-bg p-3 text-xs text-note-ink">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {t('sickPreview', {
                  tiers: LABOR_LAW.sickLeaveTiers
                    .map(
                      (tier) =>
                        `${tier.days}d ${Math.round(tier.payRate * 100)}%`
                    )
                    .join(' · '),
                })}
              </span>
            </div>
          )}
          <p className="flex items-start gap-2 text-xs leading-relaxed text-muted">
            <Info className="mt-0.5 h-3 w-3 shrink-0" />
            {t('lawDisclaimer')}
          </p>
        </form>
      </Card>

      {leaves.length === 0 ? (
        <EmptyState icon={CalendarClock} title={t('noLeaves')} />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-rule">
            {leaves.map((leave) => (
              <li
                key={leave.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div>
                  <p className="text-sm font-bold text-ink">
                    {formatDate(leave.start_date, locale)} –{' '}
                    {formatDate(leave.end_date, locale)}
                  </p>
                  <p className="text-xs font-semibold text-muted">
                    {t(leave.type)} ·{' '}
                    {t('daysCount', { count: leave.days })}
                  </p>
                  {leave.decision_note ? (
                    <p className="mt-1 text-xs text-muted">
                      {leave.decision_note}
                    </p>
                  ) : null}
                </div>
                <Badge variant={TYPE_BADGE[leave.type] ?? 'default'}>
                  {t(leave.status)}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
