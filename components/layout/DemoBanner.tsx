'use client';

/**
 * Demo Mode banner — always visible while in a demo
 * (ATTENDAI_SPEC.md Section 6).
 *
 * Rendered INSIDE the page flow (see the shells), not fixed:
 * a floating overlay covered dashboard alerts and, at some
 * widths, sat on top of the employee tab bar and swallowed
 * taps meant for the last tab.
 */
import { useTranslations } from 'next-intl';
import { FlaskConical, X } from 'lucide-react';
import { useDemo } from '@/lib/demo/context';

export function DemoBanner() {
  const t = useTranslations('demo');
  const { isDemo, exitDemo } = useDemo();

  if (!isDemo) return null;

  return (
    <div className="mb-4 flex items-center gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 px-4 py-2.5 shadow-sm">
      <FlaskConical className="h-4 w-4 shrink-0 text-amber-600" />
      <p className="text-xs font-semibold leading-snug text-amber-800">
        {t('banner')}
      </p>
      <button
        onClick={() => {
          exitDemo();
          // Full reload so Server Components re-render
          // from the live data layer.
          window.location.reload();
        }}
        className="ms-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-600 text-white transition hover:bg-amber-700"
        aria-label={t('exit')}
        title={t('exit')}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}