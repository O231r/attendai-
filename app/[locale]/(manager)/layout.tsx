import { redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { ManagerShell } from '@/components/layout/ManagerShell';
import { createServer, isSupabaseConfigured } from '@/lib/supabase/server';
import { isDemoMode, demoRole } from '@/lib/data';

/**
 * Manager/owner-only guard (FR-1.2).
 * Role is read from the `employees` table (bug #6).
 */
export default async function ManagerLayout({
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
    if (role === 'manager' || role === 'owner') {
      return <ManagerShell>{children}</ManagerShell>;
    }
    redirect(`/${locale}/home`);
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
      redirect(`/${locale}/setup`);
    }
    if (profile.role === 'employee') {
      redirect(`/${locale}/home`);
    }
    return <ManagerShell>{children}</ManagerShell>;
  } catch {
    redirect(`/${locale}/login`);
  }
}
