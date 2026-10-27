import { NextResponse } from 'next/server';
import { createServer } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Small polling endpoint for the header bell. */
export async function GET() {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ count: 0 });

  const { data: profile } = await supabase
    .from('employees')
    .select('company_id,role')
    .eq('id', user.id)
    .maybeSingle();
  if (!profile?.company_id) return NextResponse.json({ count: 0 });

  const manager = profile.role === 'owner' || profile.role === 'manager';
  let query = supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);

  if (manager) {
    query = query.eq('company_id', profile.company_id);
  } else {
    query = query.or(
      `employee_id.eq.${user.id},employee_id.is.null`
    );
  }

  const { count, error } = await query;
  if (error) {
    return NextResponse.json({ count: 0, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ count: count ?? 0 });
}
