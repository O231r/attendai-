'use client';

/**
 * Manager leave approvals (FR-5.2).
 * UUID ids only (FR-5.4 AC — enforced by
 * `decideLeave` server action and `isUuid`).
 */
import { useState } from 'react';
import { useRouter } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { CalendarClock, CheckCircle2, Hourglass, XCircle } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import { decideLeave } from '@/app/actions/leaves';
import { useDemo } from '@/lib/demo/context';
import { demoDecideLeave } from '@/lib/demo/store';
import { daysBetween, formatDate } from '@/lib/dates';
import type { LeaveRequest } from '@/lib/supabase/types';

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

export function ManagerLeavesView({
  mode,
  leaves,
  locale,
}: {
  mode: 'demo' | 'live';
  leaves: LeaveRequest[];
  locale: string;
}) {
  const t = useTranslations('leaves');
  const td = useTranslations('dashboard');
  const tt = useTranslations('toast');
  const router = useRouter();
  const { refreshDemo } = useDemo();
  const [note, setNote] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleDecide(
    id: string,
    approve: boolean
  ) {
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
      <EmptyState icon={CalendarClock} title={t('noLeaves')} />
    );
  }

  const pending = leaves.filter((l) => l.status === 'pending');
  const decided = leaves.filter((l) => l.status !== 'pending');

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-slate-900">
        {t('title')}
      </h1>

      {pending.length > 0 ? (
        <div className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-600">
            <Hourglass className="h-4 w-4 text-amber-500" />
            {td('pendingLeaves')} ({pending.length})
          </h2>
          {pending.map((leave) => (
            <Card key={leave.id} className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    {leave.employee_id.slice(0, 8)}…
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDate(leave.start_date, locale)} →{' '}
                    {formatDate(leave.end_date, locale)}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold text-slate-400">
                    {t(`type.${TYPE_LABEL[leave.type] ?? 'other'}`)} ·{' '}
                    {leave.days} {t('days')} ·{' '}
                    {Math.max(
                      0,
                      daysBetween(leave.start_date, leave.end_date) + 1
                    )}{' '}
                    {t('days')}
                  </p>
                  {leave.reason ? (
                    <p className="mt-1 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      {leave.reason}
                    </p>
                  ) : null}
                </div>
                <Badge variant="warning">{t('pending')}</Badge>
              </div>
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
          ))}
        </div>
      ) : null}

      {decided.length > 0 ? (
        <Card className="p-0">
          <CardHeader className="p-5 pb-3">
            <CardTitle>{t('title')}</CardTitle>
          </CardHeader>
          <ul className="divide-y divide-slate-100">
            {decided.map((leave) => (
              <li
                key={leave.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              >
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    {formatDate(leave.start_date, locale)} →{' '}
                    {formatDate(leave.end_date, locale)}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-400">
                    {t(`type.${TYPE_LABEL[leave.type] ?? 'other'}`)} ·{' '}
                    {leave.days} {t('days')}
                    {leave.decision_note ? ` · ${leave.decision_note}` : ''}
                  </p>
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
                  {t(`status.${leave.status}`)}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
