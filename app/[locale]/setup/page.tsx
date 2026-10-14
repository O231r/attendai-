import { redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { SetupWizard } from '@/components/setup/SetupWizard';
import { createServer, isSupabaseConfigured } from '@/lib/supabase/server';
import { isDemoMode } from '@/lib/data';
import type { Company } from '@/lib/supabase/types';

/**
 * First-owner setup wizard page (FR-1.3).
 */
export default async function SetupPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  if (await isDemoMode()) {
    redirect(`/${locale}/dashboard`);
  }
  if (!isSupabaseConfigured()) {
    redirect(`/${locale}/login`);
  }

  try {
    const supabase = await createServer();
    const { data: auth, error } = await supabase.auth.getSession();
    if (error || !auth.session?.user) {
      redirect(`/${locale}/login`);
    }

    const { data: profile } = await supabase
      .from('employees')
      .select('role, company_id')
      .eq('id', auth.session.user.id)
      .single();

    if (!profile) {
      redirect(`/${locale}/login`);
    }
    if (profile.role !== 'owner') {
      redirect(`/${locale}/dashboard`);
    }

    let company: Company | null = null;
    if (profile.company_id) {
      const { data: companyData } = await supabase
        .from('companies')
        .select('*')
        .eq('id', profile.company_id)
        .single();
      company = companyData ?? null;
    }
    if (!company) {
      redirect(`/${locale}/login`);
    }

    return (
      <div className="flex min-h-dvh items-center justify-center px-4 py-10">
        <div className="w-full max-w-2xl">
          <SetupWizard company={company} />
        </div>
      </div>
    );
  } catch {
    redirect(`/${locale}/login`);
  }
}
