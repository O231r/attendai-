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
import { CalendarClock, Send } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import { requestLeave } from '@/app/actions/leaves';
import { useDemo } from '@/lib/demo/context';
import { demoRequestLeave } from '@/lib/demo/store';
import { daysBetween, formatDate } from '@/lib/dates';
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

export function LeavesView({
  mode,
  leaves,
  locale,
  balance,
}: {
  mode: 'demo' | 'live';
  leaves: LeaveRequest[];
  locale: string;
  balance?: number | null;
}) {
  const t = useTranslations('leaves');
  const tc = useTranslations('common');
  const router = useRouter();
  const { demo, refreshDemo } = useDemo();

  const [type, setType] = useState<'annual' | 'sick' | 'unpaid' | 'other'>('annual');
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
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-slate-900">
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
                className="input-glass"
                value={type}
                onChange={(e) =>
                  setType(
                    e.target.value as
                      | 'annual'
                      | 'sick'
                      | 'unpaid'
                      | 'other'
                  )
                }
              >
                <option value="annual">{t('annual')}</option>
                <option value="sick">{t('sick')}</option>
                <option value="unpaid">{t('unpaid')}</option>
                <option value="other">{t('other')}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>
                {t('balance')}:{' '}
                {effectiveBalance != null ? effectiveBalance : '—'}{' '}
                {t('days')}
              </Label>
              <div className="input-glass flex items-center text-sm font-bold text-slate-700">
                {t('annual')}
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
              <span className="font-normal text-slate-400">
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
            <p className="text-xs font-bold text-slate-500">
              {t('days')}: {days}
            </p>
            <Button type="submit" disabled={busy}>
              <Send className="h-4 w-4" />
              {busy ? '…' : t('submit')}
            </Button>
          </div>
        </form>
      </Card>

      {leaves.length === 0 ? (
        <EmptyState icon={CalendarClock} title={t('noLeaves')} />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-slate-100">
            {leaves.map((leave) => (
              <li
                key={leave.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    {formatDate(leave.start_date, locale)} →{' '}
                    {formatDate(leave.end_date, locale)}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-400">
                    {t(`type.${leave.type}`)} · {leave.days}{' '}
                    {t('days')}
                  </p>
                  {leave.decision_note ? (
                    <p className="mt-1 text-xs text-slate-500">
                      {leave.decision_note}
                    </p>
                  ) : null}
                </div>
                <Badge variant={TYPE_BADGE[leave.type] ?? 'default'}>
                  {t(`status.${leave.status}`)}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
