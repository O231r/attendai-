import { setRequestLocale } from 'next-intl/server';
import { FileBarChart } from 'lucide-react';
import { PhasePlaceholder } from '@/components/shared/PhasePlaceholder';

/**
 * Reports (PDF + Excel) — Phase 4 (FR-5.10).
 */
export default async function ReportsPage({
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
        phase="Phase 4"
        icon={FileBarChart}
      />
    </div>
  );
}
