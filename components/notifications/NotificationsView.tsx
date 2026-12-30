'use client';

/**
 * Notification center (Phase 5), shared by both workspaces.
 *
 * The same component runs on demo data and live data. Manager rows
 * include company/employee events; employee rows only see their own
 * and company-wide messages (enforced by RLS and by the demo
 * selector).
 */
import { useMemo, useState } from 'react';
import { useRouter } from '@/lib/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  Bell,
  BellRing,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Coffee,
  FileText,
  Moon,
  SearchX,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/EmptyState';
import {
  FilterBar,
  FilterField,
  SearchField,
} from '@/components/shared/FilterControls';
import { useDemo } from '@/lib/demo/context';
import {
  demoMarkAllNotificationsRead,
  demoMarkNotificationRead,
} from '@/lib/demo/store';
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '@/app/actions/notifications';
import { NOTIFICATION_KINDS } from '@/lib/notifications/settings';
import { formatDate, formatNumber, formatTime } from '@/lib/dates';
import { useHourCycle } from '@/lib/timeFormat';
import type { NotificationRow } from '@/lib/supabase/types';

const KIND_ICON: Record<string, typeof Bell> = {
  leave_request: CalendarClock,
  leave_decision: CheckCircle2,
  contract_renewal: FileText,
  shift_reminder: Moon,
  payslip_ready: Wallet,
  late_arrival: BellRing,
  break_over: Coffee,
  system: Sparkles,
};

export function NotificationsView({
  notifications,
  employeeNames = {},
  managerView = false,
}: {
  notifications: NotificationRow[];
  employeeNames?: Record<string, string>;
  managerView?: boolean;
}) {
  const t = useTranslations('notifications');
  const locale = useLocale();
  const hourCycle = useHourCycle();
  const router = useRouter();
  const { isDemo, refreshDemo } = useDemo();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | 'unread' | 'read'>('all');
  const [kind, setKind] = useState<string>('all');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [busy, setBusy] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    return notifications
      .filter((row) => {
        if (status === 'unread' && row.read_at !== null) return false;
        if (status === 'read' && row.read_at === null) return false;
        if (kind !== 'all' && row.kind !== kind) return false;
        if (!text) return true;
        return `${row.title ?? ''} ${row.body ?? ''}`.toLowerCase().includes(text);
      })
      .sort((a, b) => {
        const direction = sort === 'newest' ? -1 : 1;
        return direction * a.created_at.localeCompare(b.created_at);
      });
  }, [notifications, query, status, kind, sort]);

  const unread = notifications.filter((row) => row.read_at === null).length;

  async function markRead(id: string) {
    setBusy(id);
    try {
      if (isDemo) {
        demoMarkNotificationRead(id);
        refreshDemo();
      } else {
        await markNotificationRead(id);
        window.dispatchEvent(new Event('attendai:notifications-changed'));
        router.refresh();
      }
    } catch {
      toast.error(t('markFailed'));
    } finally {
      setBusy(null);
    }
  }

  async function markAll() {
    setBusy('all');
    try {
      if (isDemo) {
        demoMarkAllNotificationsRead();
        refreshDemo();
      } else {
        await markAllNotificationsRead();
        window.dispatchEvent(new Event('attendai:notifications-changed'));
        router.refresh();
      }
      toast.success(t('allRead'));
    } catch {
      toast.error(t('markFailed'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t('title')}</h1>
          <p className="mt-1 text-sm text-muted">
            {t('unreadCount', { count: unread })}
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void markAll()}
          disabled={unread === 0 || busy !== null}
        >
          <CheckCheck className="h-4 w-4" />
          {t('markAllRead')}
        </Button>
      </div>

      <FilterBar>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={t('searchPlaceholder')}
        />
        <FilterField label={t('status')}>
          <Select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as 'all' | 'unread' | 'read')
            }
          >
            <option value="all">{t('all')}</option>
            <option value="unread">{t('unread')}</option>
            <option value="read">{t('read')}</option>
          </Select>
        </FilterField>
        <FilterField label={t('kindLabel')}>
          <Select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="all">{t('allKinds')}</option>
            {NOTIFICATION_KINDS.map((value) => (
              <option key={value} value={value}>
                {t(`kind.${value}`)}
              </option>
            ))}
          </Select>
        </FilterField>
        <FilterField label={t('sort')}>
          <Select
            value={sort}
            onChange={(event) => setSort(event.target.value as typeof sort)}
          >
            <option value="newest">{t('newest')}</option>
            <option value="oldest">{t('oldest')}</option>
          </Select>
        </FilterField>
      </FilterBar>

      {filtered.length === 0 ? (
        <Card className="p-0">
          <EmptyState
            icon={notifications.length === 0 ? Bell : SearchX}
            title={notifications.length === 0 ? t('noNotifications') : t('noMatches')}
            hint={
              notifications.length === 0 ? t('emptyHint') : t('filterHint')
            }
          />
        </Card>
      ) : (
        <Card className="p-0">
          <CardHeader className="border-b border-line">
            <CardTitle>{t('title')}</CardTitle>
            <span className="text-xs text-muted">
              {formatNumber(filtered.length, locale)} {t('shown')}
            </span>
          </CardHeader>
          <ul className="divide-y divide-rule">
            {filtered.map((notification) => {
              const Icon = KIND_ICON[notification.kind ?? 'system'] ?? Bell;
              const recipient =
                notification.employee_id === null
                  ? t('everyone')
                  : employeeNames[notification.employee_id] ?? t('employee');
              const unreadRow = notification.read_at === null;
              return (
                <li
                  key={notification.id}
                  className={
                    unreadRow
                      ? 'flex gap-3 bg-brand-50/40 px-4 py-4'
                      : 'flex gap-3 px-4 py-4'
                  }
                >
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-surface text-brand-600 ring-1 ring-line">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink">
                        {notification.title ?? t('untitled')}
                      </p>
                      {unreadRow && (
                        <span
                          role="status"
                          className="h-2 w-2 rounded-full bg-brand-500"
                          aria-label={t('unread')}
                        />
                      )}
                      <Badge variant="default">
                        {t(`kind.${notification.kind ?? 'system'}`)}
                      </Badge>
                      {notification.channel === 'whatsapp' && (
                        <Badge variant="info">{t('channel.whatsapp')}</Badge>
                      )}
                      {notification.delivery_error && (
                        <Badge variant="warning">{t('deliveryFailed')}</Badge>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-line text-sm text-muted">
                      {notification.body}
                    </p>
                    <p className="mt-1 text-13 text-muted">
                      {managerView && `${recipient} · `}
                      {formatDate(notification.created_at, locale)}{' '}
                      {formatTime(notification.created_at, locale, undefined, hourCycle)}
                    </p>
                    {notification.delivery_error && (
                      <p className="mt-1 text-13 text-note-ink">
                        {t('deliveryHint')}
                      </p>
                    )}
                  </div>
                  {unreadRow && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void markRead(notification.id)}
                      disabled={busy !== null}
                      aria-label={t('markRead')}
                    >
                      <CheckCheck className="h-4 w-4" />
                      <span className="hidden sm:inline">{t('markRead')}</span>
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
