'use client';

/**
 * "Unlinked accounts" banner (FR-6.5).
 * Lists employees whose profile is incomplete — queries the
 * `employees` table only. The Supabase admin API is never called
 * from the browser (Section 8, bug #3).
 *
 * A housekeeping notice, not an emergency: one line of notice ink
 * and a row of names, rather than a block of amber with an icon in
 * a circle.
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
    <div className="flex items-start gap-3 rounded-2xl border border-note-line bg-note-bg px-4 py-3">
      <UserRoundCog className="mt-0.5 h-4 w-4 shrink-0 text-note-ink" />
      <div className="min-w-0">
        <p className="text-[13px] font-bold text-note-ink">
          {t('unlinkedTitle')} —{' '}
          {t('unlinkedCount', { count: unlinked.length })}
        </p>
        <p className="mt-0.5 text-xs text-muted">{t('unlinkedHint')}</p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {unlinked.map((e) => (
            <li
              key={e.id}
              className="rounded-lg border border-line bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink"
            >
              {e.full_name ?? e.email ?? '—'}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
