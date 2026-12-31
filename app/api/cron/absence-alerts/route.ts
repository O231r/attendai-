import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { ensureAbsenceAlerts } from '@/lib/notifications/absence';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Daily absence-alert sweep.
 *
 * Auth: Vercel Cron sends `Authorization: Bearer $CRON_SECRET`.
 * A manual run can use `?secret=...`. If no secret is configured
 * the route refuses to run rather than exposing a notification
 * trigger. Schedule it once a day on your hosting cron; the
 * manager dashboard also runs the same pass on load, so alerts
 * arrive even if the cron is not scheduled yet.
 *
 * The stored notification text is Arabic here (the cron has no
 * viewer locale); whichever pass runs first wins via dedupe.
 */
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get('authorization') ?? '';
  if (header === `Bearer ${secret}`) return true;
  return new URL(request.url).searchParams.get('secret') === secret;
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json(
      { ok: false, error: 'cron_secret_not_configured' },
      { status: 503 }
    );
  }
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return NextResponse.json({
      ok: true,
      skipped: 'supabase_service_role_not_configured',
    });
  }

  const supabase = createServiceRoleClient();
  const { data: companies, error } = await supabase
    .from('companies')
    .select('id')
    .limit(5000);
  if (error) {
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: 500 }
    );
  }

  let absentTotal = 0;
  for (const company of companies ?? []) {
    try {
      const result = await ensureAbsenceAlerts(company.id, 'ar');
      absentTotal += result.absent;
    } catch {
      // One company failing must not stop the sweep for the rest.
    }
  }

  return NextResponse.json({
    ok: true,
    companies: (companies ?? []).length,
    absentEmployees: absentTotal,
  });
}
