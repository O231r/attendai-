'use client';

/**
 * Manager/owner shell: sidebar on desktop, top bar + horizontal
 * nav on mobile. Dense-but-clean dashboard style (Spec Section 2).
 */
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
  ScanEye,
  SlidersHorizontal,
  UsersRound,
  Wallet,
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
  { href: '/dashboard', key: 'nav.dashboard', icon: LayoutDashboard },
  { href: '/attendance', key: 'nav.attendance', icon: ClipboardList },
  { href: '/leaves', key: 'nav.leaves', icon: CalendarClock },
  { href: '/employees', key: 'nav.employees', icon: UsersRound },
  { href: '/shifts', key: 'nav.shifts', icon: SlidersHorizontal },
  { href: '/contracts', key: 'nav.contracts', icon: FileText },
  { href: '/notifications', key: 'nav.notifications', icon: Bell },
  { href: '/payroll', key: 'nav.payroll', icon: Wallet },
  { href: '/finance', key: 'nav.finance', icon: Landmark },
  { href: '/reports', key: 'nav.reports', icon: HandCoins },
  { href: '/ai', key: 'nav.ai', icon: ScanEye },
  { href: '/settings', key: 'nav.settings', icon: Building2 },
] as const;

export function ManagerShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const pathname = usePathname();
  const { signOut, profile } = useSession();
  const { profile: person } = useCurrentPerson();

  return (
    <div className="flex min-h-dvh">
      {/* Desktop sidebar — stays put while the page scrolls. */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col self-start border-e border-white/60 bg-white/50 backdrop-blur-xl lg:flex">
        <Link
          href="/dashboard"
          className="flex items-center gap-2.5 px-6 py-6"
        >
          <Avatar
            src={person?.avatar_url ?? null}
            name={person?.full_name ?? ''}
            id={person?.id}
            size="sm"
            shape="square"
            className="bg-gradient-to-br from-brand-600 to-cyan-500"
          />
          <div>
            <p className="text-lg font-extrabold tracking-tight text-slate-900">
              {t('app.name')}
            </p>
            <p className="text-[11px] font-medium text-slate-500">
              {t('app.tagline')}
            </p>
          </div>
        </Link>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {NAV.map(({ href, key, icon: Icon }) => {
            const active =
              pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
                  active
                    ? 'bg-gradient-to-r from-brand-600/10 to-cyan-500/10 text-brand-700'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
                )}
              >
                <Icon
                  className="h-4.5 w-4.5"
                  strokeWidth={active ? 2.4 : 2}
                />
                {t(key)}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-800">
                {profile?.full_name ?? profile?.email ?? '—'}
              </p>
              <p className="text-[11px] font-medium capitalize text-slate-500">
                {profile?.role ?? ''}
              </p>
            </div>
            <button
              onClick={() => void signOut()}
              className="rounded-xl p-2.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-600"
              aria-label={t('nav.logout')}
              title={t('nav.logout')}
            >
              <LogOut className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile + main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b border-white/60 bg-white/60 backdrop-blur-xl lg:hidden">
          <div className="flex h-16 items-center justify-between px-4">
            <Link
              href="/dashboard"
              className="flex items-center gap-2"
            >
              <Avatar
                src={person?.avatar_url ?? null}
                name={person?.full_name ?? ''}
                id={person?.id}
                size="sm"
                shape="square"
                className="h-8 w-8 bg-gradient-to-br from-brand-600 to-cyan-500"
              />
              <span className="text-lg font-extrabold tracking-tight text-slate-900">
                {t('app.name')}
              </span>
            </Link>
            <div className="flex items-center gap-1">
              <NotificationBell managerView />
              <LanguageSwitcher />
              <button
                onClick={() => void signOut()}
                className="rounded-xl p-2.5 text-slate-500 transition hover:bg-slate-100"
                aria-label={t('nav.logout')}
                title={t('nav.logout')}
              >
                <LogOut className="h-5 w-5" />
              </button>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2">
            {NAV.map(({ href, key, icon: Icon }) => {
              const active =
                pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                    active
                      ? 'bg-brand-600 text-white'
                      : 'text-slate-500 hover:bg-slate-100'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t(key)}
                </Link>
              );
            })}
          </nav>
        </header>

        <main className="flex-1 px-4 py-6 lg:px-8">
          <DemoBanner />
          {children}
        </main>
      </div>
      <HumainPanel />
    </div>
  );
}
