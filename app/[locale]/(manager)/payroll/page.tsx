import { setRequestLocale } from 'next-intl/server';
import { Wallet } from 'lucide-react';
import { PhasePlaceholder } from '@/components/shared/PhasePlaceholder';

/**
 * Payroll — Phase 4 (FR-9.1).
 */
export default async function PayrollPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  void locale;

  return (
    <div className="py-10">
      <PhasePlaceholder phase="Phase 4" icon={Wallet} />
    </div>
  );
}
