import { redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { EmployeeShell } from '@/components/layout/EmployeeShell';
import { createServer, isSupabaseConfigured } from '@/lib/supabase/server';
import { isDemoMode, demoRole } from '@/lib/data';

/**
 * Employee-only guard (FR-1.2).
 * Role is read from the `employees` table; a manager
 * email can never land on the employee view (bug #6).
 */
export default async function EmployeeLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const demo = await isDemoMode();
  if (demo) {
    const role = await demoRole();
    if (role === 'employee') {
      return <EmployeeShell>{children}</EmployeeShell>;
    }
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
      .select('role')
      .eq('id', auth.session.user.id)
      .single();
    if (!profile) {
      // No employee row (trigger failure) → setup wizard
      redirect(`/${locale}/setup`);
    }
    if (profile.role !== 'employee') {
      redirect(`/${locale}/dashboard`);
    }
    return <EmployeeShell>{children}</EmployeeShell>;
  } catch {
    redirect(`/${locale}/login`);
  }
}
