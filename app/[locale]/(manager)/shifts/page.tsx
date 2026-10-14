import { setRequestLocale } from 'next-intl/server';
import { SlidersHorizontal } from 'lucide-react';
import { PhasePlaceholder } from '@/components/shared/PhasePlaceholder';

/**
 * Manager shift planner — Phase 3 (FR-4.1).
 * Honest placeholder until then (Spec Section 9:
 * proper empty states on every screen).
 */
export default async function ManagerShiftsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  void locale;

  return (
    <div className="py-10">
      <PhasePlaceholder
        phase="Phase 3"
        icon={SlidersHorizontal}
      />
    </div>
  );
}
