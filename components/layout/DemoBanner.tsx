'use client';

/**
 * Local Mode banner — always visible while the browser-local
 * database is open. It is the control panel: switch workspace
 * without losing data, restore the sample company, or exit.
 *
 * Rendered INSIDE the page flow (see the shells), not fixed:
 * a floating overlay covered dashboard alerts and, at some
 * widths, sat on top of the employee tab bar and swallowed
 * taps meant for the last tab.
 */
import { useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import {
  Building2,
  HardDrive,
  RotateCcw,
  UserRound,
  X,
} from 'lucide-react';
import { useDemo } from '@/lib/demo/context';
import { enterDemo, leaveDemo, resetDemo } from '@/lib/demo/store';

export function DemoBanner() {
  const t = useTranslations('demo');
  const locale = useLocale();
  const { isDemo, demo } = useDemo();
  const [busy, setBusy] = useState(false);

  if (!isDemo) return null;

  const role = demo?.role ?? 'employee';
  const isManager = role === 'manager' || role === 'owner';

  function reload() {
    // Full reload so Server Components re-render from the
    // layer the cookie points at.
    window.location.reload();
  }

  function switchRole() {
    setBusy(true);
    enterDemo(isManager ? 'employee' : 'manager');
    // A hard navigation, not router.push(): the role cookie decides
    // which layout the server renders, and the demo store decides
    // what the client renders. A soft push keeps the root layout
    // (and with it DemoProvider's stale state) mounted across the
    // change, so the banner and the avatar both show the old role.
    window.location.assign(`/${locale}/`);
  }

  function onReset() {
    setBusy(true);
    resetDemo();
    reload();
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-cyan-50 px-4 py-2.5 shadow-sm">
      <HardDrive className="h-4 w-4 shrink-0 text-emerald-600" />
      <p className="min-w-0 flex-1 text-xs font-semibold leading-snug text-emerald-900">
        {t('banner')}
      </p>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={switchRole}
          disabled={busy}
          title={t('switchRole')}
          className="flex items-center gap-1.5 rounded-lg bg-white/70 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 transition hover:bg-white disabled:opacity-60"
        >
          {isManager ? (
            <UserRound className="h-3.5 w-3.5" />
          ) : (
            <Building2 className="h-3.5 w-3.5" />
          )}
          {isManager ? t('toEmployee') : t('toManager')}
        </button>

        <button
          type="button"
          onClick={onReset}
          disabled={busy}
          title={t('resetHint')}
          className="flex items-center gap-1.5 rounded-lg bg-white/70 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 transition hover:bg-white disabled:opacity-60"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t('reset')}
        </button>

        <button
          type="button"
          onClick={() => {
            leaveDemo();
            reload();
          }}
          title={t('exit')}
          aria-label={t('exit')}
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white transition hover:bg-emerald-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}