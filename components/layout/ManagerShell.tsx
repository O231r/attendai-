'use client';

/**
 * Manager/owner shell: 240px sidebar on desktop, top bar plus a
 * five-slot bottom bar on phones.
 *
 * The phone bar holds four destinations and a More sheet for the
 * rest. A horizontally scrolling strip was the obvious move and the
 * wrong one: the last label sat against the screen edge, taps meant
 * for the bar landed on the clipped pill, and no screen ever showed
 * more than five of the twelve destinations at once.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/lib/navigation';
import {
  Bell,
  Building2,
  CalendarClock,
  ClipboardList,
  FileText,
  HandCoins,
  Landmark,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  ScanEye,
  SlidersHorizontal,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSession } from '@/lib/auth/session-context';
import { useCurrentPerson } from '@/lib/auth/current-person';
import { Avatar } from '@/components/shared/Avatar';
import { LanguageSwitcher } from '@/components/shared/LanguageSwitcher';
import { DemoBanner } from '@/components/layout/DemoBanner';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { HumainPanel } from '@/components/assistant/HumainPanel';

type NavItem = {
  href: string;
  key: string;
  icon: typeof LayoutDashboard;
};

const GROUPS: { labelKey: string; items: NavItem[] }[] = [
  {
    labelKey: 'nav.groupToday',
    items: [
      { href: '/dashboard', key: 'nav.dashboard', icon: LayoutDashboard },
      { href: '/attendance', key: 'nav.attendance', icon: ClipboardList },
      { href: '/leaves', key: 'nav.leaves', icon: CalendarClock },
      { href: '/shifts', key: 'nav.shifts', icon: SlidersHorizontal },
      { href: '/notifications', key: 'nav.notifications', icon: Bell },
    ],
  },
  {
    labelKey: 'nav.groupPeople',
    items: [
      { href: '/employees', key: 'nav.employees', icon: UsersRound },
      { href: '/contracts', key: 'nav.contracts', icon: FileText },
    ],
  },
  {
    labelKey: 'nav.groupMoney',
    items: [
      { href: '/payroll', key: 'nav.payroll', icon: Wallet },
      { href: '/finance', key: 'nav.finance', icon: Landmark },
      { href: '/reports', key: 'nav.reports', icon: HandCoins },
    ],
  },
  {
    labelKey: 'nav.groupWorkspace',
    items: [
      { href: '/ai', key: 'nav.ai', icon: ScanEye },
      { href: '/settings', key: 'nav.settings', icon: Building2 },
    ],
  },
];

const ALL_ITEMS = GROUPS.flatMap((group) => group.items);

/** Four destinations plus More fills a phone bar without crowding. */
const BAR_HREFS = ['/dashboard', '/attendance', '/employees', '/payroll'];
const BAR_ITEMS = BAR_HREFS.map(
  (href) => ALL_ITEMS.find((item) => item.href === href)!
);
const SHEET_ITEMS = ALL_ITEMS.filter((item) => !BAR_HREFS.includes(item.href));

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function ManagerShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const pathname = usePathname();
  const { signOut } = useSession();
  const { profile: person } = useCurrentPerson();
  const [moreOpen, setMoreOpen] = useState(false);
  const currentItem = ALL_ITEMS.find((item) => isActive(pathname, item.href));

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="skip-link">
        {t('nav.skipToContent')}
      </a>

      {/* Desktop sidebar — stays put while the page scrolls. */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col self-start border-e border-line glass lg:flex">
        <Link href="/dashboard" className="flex items-center gap-2.5 px-5 py-5">
          <Avatar
            src={person?.avatar_url ?? null}
            name={person?.full_name ?? ''}
            id={person?.id}
            size="sm"
            shape="square"
            className="bg-gradient-to-b from-brand-500 to-brand-600 text-on-primary"
          />
          <div className="min-w-0">
            <p className="truncate text-base font-bold tracking-tight text-ink">
              {t('app.name')}
            </p>
          </div>
        </Link>

        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          {GROUPS.map(({ labelKey, items }) => (
            <div key={labelKey}>
              <p className="px-2.5 pb-1 pt-4 text-xs font-bold text-faint">
                {t(labelKey)}
              </p>
              <ul className="space-y-0.5">
                {items.map(({ href, key, icon: Icon }) => {
                  const active = isActive(pathname, href);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'group flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-medium transition-colors',
                          active
                            ? 'bg-gradient-to-l from-brand-600 to-brand-500 text-on-primary shadow-md'
                            : 'text-muted hover:bg-raised hover:text-ink'
                        )}
                      >
                        <Icon
                          className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-110"
                          strokeWidth={active ? 2.3 : 1.9}
                        />
                        <span className="truncate">{t(key)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="flex items-center gap-2 border-t border-line p-3">
          <Avatar
            src={person?.avatar_url ?? null}
            name={person?.full_name ?? ''}
            id={person?.id}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-ink">
              {person?.full_name ?? person?.email ?? '—'}
            </p>
            <p className="truncate text-xs text-muted">
              {person?.role ? t(`employees.roles.${person.role}`) : ''}
            </p>
          </div>
          <button
            onClick={() => void signOut()}
            className="shrink-0 rounded-lg p-2 text-muted transition-colors hover:bg-raised hover:text-ink"
            aria-label={t('nav.logout')}
            title={t('nav.logout')}
          >
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      </aside>

      {/* Mobile + main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b border-line glass lg:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Link href="/dashboard" className="flex min-w-0 items-center gap-2">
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
              <NotificationBell managerView />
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
          className="flex-1 px-4 pb-24 pt-5 lg:px-6 lg:pb-6 lg:pt-6"
        >
          <DemoBanner />
          <div
            key={pathname}
            className="animate-[page-in_0.22s_ease-out]"
          >
            {children}
          </div>
        </main>

        <nav
          aria-label={t('nav.menu')}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line glass pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          <div className="mx-auto grid max-w-2xl grid-cols-5">
            {BAR_ITEMS.map(({ href, key, icon: Icon }) => {
              const active = isActive(pathname, href);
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
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-expanded={moreOpen}
              aria-haspopup="dialog"
              className="flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-semibold text-faint transition-colors hover:text-ink"
            >
              <MoreHorizontal className="h-[22px] w-[22px]" strokeWidth={1.9} />
              <span className="max-w-full truncate">{t('nav.more')}</span>
            </button>
          </div>
        </nav>
      </div>

      {moreOpen ? <MoreSheet onClose={() => setMoreOpen(false)} /> : null}

      <HumainPanel />
    </div>
  );
}

function MoreSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations();
  const pathname = usePathname();

  return (
    <div
      className="animate-[scrim-in_0.18s_ease-out] fixed inset-0 z-50 flex items-end justify-center bg-black/45 lg:hidden"
      onMouseUp={(e) => {
        if (e.currentTarget === e.target) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('nav.more')}
        className="animate-[dialog-in_0.2s_ease-out] w-full rounded-t-3xl bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl"
      >
        <div className="mb-2 flex items-center justify-between px-1">
          <p className="text-sm font-bold text-ink">{t('nav.more')}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <ul className="grid grid-cols-2 gap-1">
          {SHEET_ITEMS.map(({ href, key, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  onClick={onClose}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl px-3 py-3 text-sm font-medium transition-colors',
                    active
                      ? 'bg-gradient-to-l from-brand-600 to-brand-500 text-on-primary shadow-md'
                      : 'text-muted hover:bg-raised hover:text-ink'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                  <span className="truncate">{t(key)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
