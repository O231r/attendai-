'use client';

/**
 * Bell link with an unread badge. Demo Mode reads the local store;
 * Live Mode asks the tiny unread-count endpoint.
 */
import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { Link, usePathname } from '@/lib/navigation';
import { useDemo } from '@/lib/demo/context';
import { useTranslations } from 'next-intl';

export function NotificationBell({
  managerView = false,
  className = '',
}: {
  managerView?: boolean;
  className?: string;
}) {
  const { demo, isDemo, mounted } = useDemo();
  const pathname = usePathname();
  const t = useTranslations('notifications');
  const [liveCount, setLiveCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!mounted) {
      return () => {
        cancelled = true;
      };
    }
    if (!isDemo) {
      const load = () =>
        fetch('/api/notifications/unread')
          .then((response) => (response.ok ? response.json() : { count: 0 }))
          .then((payload: { count?: number }) => {
            if (!cancelled) setLiveCount(Number(payload.count ?? 0));
          })
          .catch(() => {
            if (!cancelled) setLiveCount(0);
          });
      void load();
      window.addEventListener('attendai:notifications-changed', load);
      return () => {
        cancelled = true;
        window.removeEventListener('attendai:notifications-changed', load);
      };
    }
    return () => {
      cancelled = true;
    };
  }, [isDemo, mounted, pathname]);

  const demoCount = demo
    ? demo.notifications.filter(
        (notification) =>
          notification.read_at === null &&
          (managerView ||
            notification.employee_id === demo.profile.id ||
            notification.employee_id === null)
      ).length
    : 0;

  const count = isDemo ? demoCount : liveCount;
  const href = managerView ? '/notifications' : '/me/notifications';

  return (
    <Link
      href={href as never}
      className={`relative inline-flex h-11 w-11 items-center justify-center rounded-xl text-muted transition-colors hover:bg-raised hover:text-ink ${className}`}
      aria-label={count > 0 ? t('bellUnread', { count }) : t('title')}
    >
      <Bell className="h-5 w-5" />
      {count > 0 && (
        <span className="absolute -end-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-negative px-1 text-xs font-bold text-white">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}
