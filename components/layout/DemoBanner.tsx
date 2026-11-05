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
    <div className="mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-2xl border border-line bg-surface px-3 py-2.5">
      <HardDrive className="h-4 w-4 shrink-0 text-data" />
      <p className="min-w-0 flex-1 basis-44 text-13 font-semibold leading-snug text-ink">
        {t('banner')}
      </p>

      <div className="ms-auto flex shrink-0 items-center gap-1.5 sm:ms-0">
        <button
          type="button"
          onClick={switchRole}
          disabled={busy}
          title={t('switchRole')}
          className="flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-bold text-ink transition-colors hover:bg-raised disabled:opacity-60"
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
          className="flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-bold text-ink transition-colors hover:bg-raised disabled:opacity-60"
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
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted transition-colors hover:bg-raised hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}