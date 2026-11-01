/**
 * Honest "this screen is in a later phase" state.
 * Spec Section 9: proper empty/loading/error states on
 * every screen — a real placeholder beats a fake page.
 *
 * The icon is chosen by NAME, not passed as a component:
 * a Server Component cannot hand a function to a Client
 * Component ("Functions cannot be passed directly to
 * Client Components"), which crashed /shifts, /payroll
 * and /reports with a 500.
 */
import { useTranslations } from 'next-intl';
import {
  BarChart3,
  CalendarClock,
  FileBarChart,
  Landmark,
  SlidersHorizontal,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Card } from '@/components/ui/card';

const ICONS: Record<string, LucideIcon> = {
  calendar: CalendarClock,
  shifts: SlidersHorizontal,
  wallet: Wallet,
  payroll: Landmark,
  reports: FileBarChart,
  charts: BarChart3,
};

export function PhasePlaceholder({
  phase,
  icon,
}: {
  phase: string;
  /** Key of ICONS above — never a component reference. */
  icon: keyof typeof ICONS | string;
}) {
  const t = useTranslations('phase');
  const Icon = ICONS[icon] ?? CalendarClock;

  return (
    <Card className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500/10 to-cyan-500/10 text-brand-600">
        <Icon className="h-7 w-7" />
      </span>
      <p className="text-sm font-bold text-slate-700">
        {t('coming', { phase })}
      </p>
      <p className="max-w-sm text-xs leading-relaxed text-slate-500">
        {t('description', { phase })}
      </p>
    </Card>
  );
}