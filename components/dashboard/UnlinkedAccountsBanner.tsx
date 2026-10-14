'use client';

/**
 * "Unlinked accounts" banner (FR-6.5).
 * Lists employees whose profile is incomplete —
 * queries the `employees` table only. The Supabase
 * admin API is never called from the browser
 * (Section 8, bug #3).
 */
import { useTranslations } from 'next-intl';
import { UserRoundCog } from 'lucide-react';
import type { Employee } from '@/lib/supabase/types';

export function UnlinkedAccountsBanner({
  unlinked,
}: {
  unlinked: Employee[];
}) {
  const t = useTranslations('dashboard');

  if (unlinked.length === 0) return null;

  return (
    <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
        <UserRoundCog className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-bold text-amber-800">
          {t('unlinkedTitle')} — {t('unlinkedCount', { count: unlinked.length })}
        </p>
        <p className="mt-0.5 text-xs text-amber-700">{t('unlinkedHint')}</p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {unlinked.map((e) => (
            <li
              key={e.id}
              className="rounded-full bg-white/70 px-2.5 py-1 text-[11px] font-bold text-amber-800"
            >
              {e.full_name ?? e.email ?? '—'}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
