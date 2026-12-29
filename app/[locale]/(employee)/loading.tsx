import { getTranslations } from 'next-intl/server';
import { Card } from '@/components/ui/card';

/**
 * Instant navigation feedback for the employee workspace:
 * Next renders this skeleton immediately on navigation while
 * the page's server data loads, instead of leaving the old
 * screen frozen until the last query finishes. Mirrors the
 * demo skeleton's shape (flat raised bars, no shimmer).
 */
export default async function EmployeeLoading() {
  const t = await getTranslations('common');
  return (
    <div className="space-y-5" aria-busy="true">
      <span className="sr-only">{t('loading')}</span>
      <div className="h-8 w-56 animate-pulse rounded-xl bg-raised" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-24 animate-pulse rounded-3xl bg-raised"
          />
        ))}
      </div>
      <Card className="p-0">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-14 animate-pulse border-b border-line last:border-0"
          />
        ))}
      </Card>
    </div>
  );
}
