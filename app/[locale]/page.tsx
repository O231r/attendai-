import { redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { resolveRouteForRole } from '@/lib/auth/routing';
import { createServer, isSupabaseConfigured } from '@/lib/supabase/server';
import { demoRole } from '@/lib/data';

/**
 * Role-based root redirect (FR-1.2).
 * The role is ALWAYS read from the `employees` table —
 * never from the session metadata (Section 8, bug #6).
 */
export default async function RootPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  // Demo Mode: the cookie carries the demo role.
  const demoRoleValue = await demoRole();
  if (demoRoleValue) {
    redirect(
      `/${locale}/${demoRoleValue === 'employee' ? 'home' : 'dashboard'}`
    );
  }

  if (!isSupabaseConfigured()) {
    redirect(`/${locale}/login`);
  }

  try {
    const supabase = await createServer();
    const { data: auth, error: authError } =
      await supabase.auth.getSession();
    if (authError || !auth.session?.user) {
      redirect(`/${locale}/login`);
    }
    const { data: profile } = await supabase
      .from('employees')
      .select('role')
      .eq('id', auth.session.user.id)
      .single();
    redirect(`/${locale}${resolveRouteForRole(profile?.role)}`);
  } catch {
    redirect(`/${locale}/login`);
  }
}
