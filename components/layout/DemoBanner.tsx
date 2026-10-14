'use client';

/**
 * Demo Mode banner — always visible while in a demo
 * (ATTENDAI_SPEC.md Section 6).
 */
import { useTranslations } from 'next-intl';
import { FlaskConical, X } from 'lucide-react';
import { useDemo } from '@/lib/demo/context';

export function DemoBanner() {
  const t = useTranslations('demo');
  const { isDemo, exitDemo } = useDemo();

  if (!isDemo) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 sm:bottom-4 sm:left-auto sm:right-4 sm:top-auto sm:w-96">
      <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 px-4 py-3 shadow-lg shadow-amber-500/10 backdrop-blur-xl">
        <FlaskConical className="h-5 w-5 shrink-0 text-amber-600" />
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
          className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white transition hover:bg-amber-700"
          aria-label={t('exit')}
          title={t('exit')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
