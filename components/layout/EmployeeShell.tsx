'use client';

/**
 * Employee mobile-first shell: top bar + bottom tab bar.
 * Spec Section 2: mobile-first for the employee side.
 */
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/lib/navigation';
import {
  CalendarClock,
  ClipboardList,
  House,
  LogOut,
  SlidersHorizontal,
  UserRound,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSession } from '@/lib/auth/session-context';
import { useCurrentPerson } from '@/lib/auth/current-person';
import { Avatar } from '@/components/shared/Avatar';
import { LanguageSwitcher } from '@/components/shared/LanguageSwitcher';
import { DemoBanner } from '@/components/layout/DemoBanner';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { HumainPanel } from '@/components/assistant/HumainPanel';

const NAV = [
  { href: '/home', key: 'nav.home', icon: House },
  { href: '/me/attendance', key: 'nav.attendance', icon: ClipboardList },
  { href: '/me/leaves', key: 'nav.leaves', icon: CalendarClock },
  { href: '/me/shifts', key: 'nav.shifts', icon: SlidersHorizontal },
  { href: '/me/profile', key: 'nav.profile', icon: UserRound },
] as const;

export function EmployeeShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const pathname = usePathname();
  const { signOut } = useSession();
  const { profile: person } = useCurrentPerson();
  const currentItem = NAV.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="skip-link">
        {t('nav.skipToContent')}
      </a>
      <header className="sticky top-0 z-40 border-b border-line glass">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <Link href="/home" className="flex min-w-0 items-center gap-2">
            <Avatar
              src={person?.avatar_url ?? null}
              name={person?.full_name ?? ''}
              id={person?.id}
              size="sm"
              shape="square"
              className="h-7 w-7 shrink-0 bg-gradient-to-b from-brand-500 to-brand-600 text-on-primary"
            />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-base font-bold tracking-tight text-ink">
                {t('app.name')}
              </span>
              {currentItem ? (
                <span className="block truncate text-xs text-muted">
                  {t(currentItem.key)}
                </span>
              ) : null}
            </span>
          </Link>
          <div className="flex items-center gap-1">
            <NotificationBell />
            <LanguageSwitcher />
            <button
              onClick={() => void signOut()}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink"
              aria-label={t('nav.logout')}
              title={t('nav.logout')}
            >
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      <main
        id="main"
        className="mx-auto w-full max-w-3xl flex-1 px-4 py-5 pb-28"
      >
        <DemoBanner />
        <div key={pathname} className="animate-[page-in_0.22s_ease-out]">
          {children}
        </div>
      </main>

      <nav
        aria-label={t('nav.menu')}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line glass pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5">
          {NAV.map(({ href, key, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-semibold transition-colors',
                  active ? 'text-ink' : 'text-faint hover:text-ink'
                )}
              >
                <Icon
                  className="h-[22px] w-[22px]"
                  strokeWidth={active ? 2.3 : 1.9}
                />
                <span className="max-w-full truncate">{t(key)}</span>
              </Link>
            );
          })}
        </div>
      </nav>
      <HumainPanel />
    </div>
  );
}
