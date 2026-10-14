'use client';

/**
 * Honest "this screen is in a later phase" state.
 * Spec Section 9: proper empty/loading/error states on
 * every screen — a real placeholder beats a fake page.
 */
import { useTranslations } from 'next-intl';
import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';

export function PhasePlaceholder({
  phase,
  icon: Icon,
}: {
  phase: string;
  icon: LucideIcon;
}) {
  const t = useTranslations('phase');

  return (
    <Card className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500/10 to-cyan-500/10 text-brand-600">
        <Icon className="h-7 w-7" />
      </span>
      <p className="text-sm font-bold text-slate-700">
        {t('coming', { phase })}
      </p>
      <p className="max-w-sm text-xs leading-relaxed text-slate-400">
        {t('description', { phase })}
      </p>
    </Card>
  );
}
