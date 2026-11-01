'use client';

/**
 * Alerts panel (FR-6.3): late arrivals, missed
 * check-outs, expiring contracts, pending leave
 * requests (with approve/reject), over-limit breaks.
 */
import { useState } from 'react';
import { useRouter } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  AlarmClock,
  CalendarClock,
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

export function AlertsPanel({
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

  const severityIcon = {
    danger: <XCircle className="h-4 w-4 text-red-500" />,
    warning: <AlarmClock className="h-4 w-4 text-amber-500" />,
    info: <FileWarning className="h-4 w-4 text-brand-500" />,
  };

  return (
    <div className="space-y-5">
      <Card className="p-0">
        <CardHeader className="p-5 pb-3">
          <CardTitle className="flex items-center gap-2">
            <AlarmClock className="h-4 w-4 text-brand-500" />
            {t('alerts')}
          </CardTitle>
        </CardHeader>
        {alerts.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-slate-500">
            {t('noAlerts')}
          </p>
        ) : (
          <ul className="space-y-2 px-5 pb-5">
            {alerts.map((a) => (
              <li
                key={a.id}
                className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5"
              >
                <span className="mt-0.5">{severityIcon[a.severity]}</span>
                <p className="text-sm font-semibold text-slate-700">
                  {a.text}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Pending leave requests with inline decisions (FR-5.2) */}
      {data.pendingLeaves.length > 0 ? (
        <Card className="p-5">
          <CardTitle className="mb-4 flex items-center gap-2">
            <Hourglass className="h-4 w-4 text-brand-500" />
            {t('pendingLeaves')}
          </CardTitle>
          <ul className="space-y-4">
            {data.pendingLeaves.map((leave) => (
              <li
                key={leave.id}
                className="rounded-2xl border border-slate-100 p-4"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-800">
                      {leave.employee?.full_name ?? t('noName')}
                    </p>
                    <p className="text-xs text-slate-500">
                      {leave.days} {tl('days')}
                    </p>
                    <p className="mt-1 text-[11px] font-semibold text-slate-500">
                      {tl(leave.type)} ·{' '}
                      {formatDate(leave.start_date, locale)} →{' '}
                      {formatDate(leave.end_date, locale)}
                    </p>
                  </div>
                  <Badge variant="warning">{tl('pending')}</Badge>
                </div>
                {leave.reason ? (
                  <p className="mb-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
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
      ) : null}

      {/* Charts placeholder (FR-6.4 → Phase 2) */}
      <Card className="flex flex-col items-center gap-2 p-8 text-center">
        <CalendarClock className="h-8 w-8 text-slate-200" />
        <p className="text-sm font-bold text-slate-500">
          {t('attendanceTrend')}
        </p>
        <p className="text-xs text-slate-500">{t('chartsPhase2')}</p>
      </Card>
    </div>
  );
}
