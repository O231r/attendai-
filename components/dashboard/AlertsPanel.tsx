'use client';

/**
 * Alerts panel (FR-6.3): late arrivals, missed check-outs,
 * expiring contracts, over-limit breaks. Pending leave requests
 * get their own card (PendingLeavesPanel) because a decision
 * needs far more room than a one-line alert.
 *
 * A row is a hairline apart from the next, never a coloured card:
 * colour here means "this one is wrong", so it only appears on the
 * two severities that actually are.
 */
import { useState } from 'react';
import { useRouter } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  AlarmClock,
  CheckCircle2,
  FileWarning,
  Hourglass,
  XCircle,
} from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { decideLeave } from '@/app/actions/leaves';
import { useDemo } from '@/lib/demo/context';
import { demoDecideLeave } from '@/lib/demo/store';
import { rpcErrorKey } from '@/lib/auth/routing';
import { daysBetween, formatDate } from '@/lib/dates';
import type {
  AttendanceLog,
  BreakRow,
  Contract,
  Employee,
  LeaveRequest,
} from '@/lib/supabase/types';

export interface AlertsData {
  lateLogs: (AttendanceLog & { employee: Employee | null })[];
  missedCheckouts: (AttendanceLog & { employee: Employee | null })[];
  overLimitBreaks: (BreakRow & { employee: Employee | null })[];
  expiringContracts: (Contract & { employee: Employee | null })[];
  pendingLeaves: (LeaveRequest & { employee: Employee | null })[];
}

interface AlertItem {
  id: string;
  severity: 'danger' | 'warning' | 'info';
  text: string;
}

export function AlertsPanel({ data }: { data: AlertsData }) {
  const t = useTranslations('dashboard');
  const alerts: AlertItem[] = [];

  for (const l of data.lateLogs) {
    alerts.push({
      id: `late-${l.id}`,
      severity: 'warning',
      text: t('lateArrival', {
        name: l.employee?.full_name ?? t('noName'),
        minutes: l.late_minutes ?? 0,
      }),
    });
  }
  for (const l of data.missedCheckouts) {
    alerts.push({
      id: `missed-${l.id}`,
      severity: 'danger',
      text: t('missedCheckout', {
        name: l.employee?.full_name ?? t('noName'),
      }),
    });
  }
  for (const c of data.expiringContracts) {
    if (!c.end_date) continue;
    alerts.push({
      id: `contract-${c.id}`,
      severity: 'info',
      text: t('contractExpiring', {
        name: c.employee?.full_name ?? t('noName'),
        days: Math.max(
          0,
          daysBetween(new Date().toISOString().slice(0, 10), c.end_date)
        ),
      }),
    });
  }
  for (const b of data.overLimitBreaks) {
    const minutes = b.ended_at
      ? Math.round(
          (new Date(b.ended_at).getTime() -
            new Date(b.started_at).getTime()) /
            60000
        )
      : Math.round(
          (Date.now() - new Date(b.started_at).getTime()) / 60000
        );
    if (minutes > 60) {
      alerts.push({
        id: `break-${b.id}`,
        severity: 'danger',
        text: t('breakOver', {
          name: b.employee?.full_name ?? t('noName'),
        }),
      });
    }
  }

  const icon = {
    danger: <XCircle className="h-4 w-4 text-negative" />,
    warning: <AlarmClock className="h-4 w-4 text-note-ink" />,
    info: <FileWarning className="h-4 w-4 text-muted" />,
  };

  return (
    <Card className="p-0">
      <CardHeader className="flex flex-row items-center justify-between gap-3 p-5 pb-3">
        <CardTitle className="flex items-center gap-2">
          <AlarmClock className="h-4 w-4 text-muted" />
          {t('alerts')}
        </CardTitle>
        {alerts.length > 0 ? (
          <p className="text-xs font-semibold tabular-nums text-muted">
            {t('alertCount', { count: alerts.length })}
          </p>
        ) : null}
      </CardHeader>
      {alerts.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-muted">{t('noAlerts')}</p>
      ) : (
        <ul className="divide-y divide-rule border-t border-rule">
          {alerts.map((a) => (
            <li key={a.id} className="flex items-start gap-3 px-5 py-3">
              <span className="mt-0.5 shrink-0">{icon[a.severity]}</span>
              <p className="min-w-0 flex-1 text-[13px] font-semibold text-ink">
                {a.text}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function PendingLeavesPanel({
  data,
  mode,
  locale,
  onDecided,
}: {
  data: AlertsData;
  mode: 'demo' | 'live';
  locale: string;
  onDecided: () => void;
}) {
  const t = useTranslations('dashboard');
  const tc = useTranslations('errors');
  const tl = useTranslations('leaves');
  const tt = useTranslations('toast');
  const router = useRouter();
  const { refreshDemo } = useDemo();
  const [note, setNote] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  if (data.pendingLeaves.length === 0) return null;

  async function handleDecide(
    leave: LeaveRequest & { employee: Employee | null },
    approve: boolean
  ) {
    setBusyId(leave.id);
    try {
      const decisionNote = note[leave.id]?.trim() || null;
      if (mode === 'demo') {
        demoDecideLeave(leave.id, approve, decisionNote);
        refreshDemo();
      } else {
        await decideLeave(leave.id, approve, decisionNote);
        router.refresh();
      }
      toast.success(tt('leaveDecided'));
      onDecided();
    } catch (err) {
      // The RPC raises the exception key inside the message
      // (e.g. "insufficient_balance") — map it to a UI string.
      const key = rpcErrorKey(err);
      toast.error(
        key === 'insufficient_balance'
          ? tl('insufficientBalance')
          : tc(key)
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="p-5">
      <CardTitle className="mb-4 flex items-center gap-2">
        <Hourglass className="h-4 w-4 text-muted" />
        {t('pendingLeaves')}
      </CardTitle>
      <ul className="space-y-4">
        {data.pendingLeaves.map((leave) => (
          <li
            key={leave.id}
            className="rounded-2xl border border-line p-4"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-ink">
                  {leave.employee?.full_name ?? t('noName')}
                </p>
                <p className="text-xs tabular-nums text-muted">
                  {tl('daysCount', { count: leave.days })}
                </p>
                <p className="mt-1 text-xs font-semibold text-faint">
                  {tl(leave.type)} ·{' '}
                  {formatDate(leave.start_date, locale)} –{' '}
                  {formatDate(leave.end_date, locale)}
                </p>
              </div>
              <Badge variant="warning">{tl('pending')}</Badge>
            </div>
            {leave.reason ? (
              <p className="mb-3 rounded-xl bg-raised px-3 py-2 text-xs text-muted">
                {leave.reason}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={note[leave.id] ?? ''}
                onChange={(e) =>
                  setNote((n) => ({
                    ...n,
                    [leave.id]: e.target.value,
                  }))
                }
                placeholder={t('decisionNote')}
                className="min-w-40 flex-1"
              />
              <Button
                size="sm"
                disabled={busyId === leave.id}
                onClick={() => void handleDecide(leave, true)}
              >
                <CheckCircle2 className="h-4 w-4" />
                {t('approve')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={busyId === leave.id}
                onClick={() => void handleDecide(leave, false)}
              >
                <XCircle className="h-4 w-4" />
                {t('reject')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
