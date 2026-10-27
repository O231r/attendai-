'use client';

/**
 * Bell link with an unread badge. Demo Mode reads the local store;
 * Live Mode asks the tiny unread-count endpoint.
 */
import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { Link, usePathname } from '@/lib/navigation';
import { useDemo } from '@/lib/demo/context';

export function NotificationBell({
  managerView = false,
  className = '',
}: {
  managerView?: boolean;
  className?: string;
}) {
  const { demo, isDemo, mounted } = useDemo();
  const pathname = usePathname();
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
      className={`relative inline-flex h-10 w-10 items-center justify-center rounded-2xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 ${className}`}
      aria-label={
        count > 0 ? `Notifications, ${count} unread` : 'Notifications'
      }
    >
      <Bell className="h-5 w-5" />
      {count > 0 && (
        <span className="absolute -end-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}
