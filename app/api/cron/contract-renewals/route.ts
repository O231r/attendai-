import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { todayInZone } from '@/lib/dates';
import {
  isoDaysAhead,
  planContractRenewals,
} from '@/lib/contracts/renewals';
import { deliverToManagers } from '@/lib/notifications/service';
import type { Contract, Employee } from '@/lib/supabase/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Nightly contract-renewal cron (FR-8.2).
 *
 * Auth: Vercel Cron sends `Authorization: Bearer $CRON_SECRET`.
 * A manual run can use `?secret=...`. If no secret is configured the
 * route refuses to run rather than exposing a notification trigger.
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
  const today = todayInZone();
  const in90 = isoDaysAhead(today, 90);

  const { data: contractRows, error: contractError } = await supabase
    .from('contracts')
    .select('*')
    .eq('status', 'active')
    .not('end_date', 'is', null)
    .gte('end_date', today)
    .lte('end_date', in90)
    .limit(2_000);
  if (contractError) {
    return NextResponse.json(
      { ok: false, error: contractError.message },
      { status: 500 }
    );
  }
  const contracts = (contractRows ?? []) as Contract[];
  const plans = planContractRenewals(contracts, today);
  if (plans.length === 0) {
    return NextResponse.json({ ok: true, planned: 0, notified: 0 });
  }

  const employeeIds = [...new Set(contracts.map((contract) => contract.employee_id))];
  const { data: employeeRows, error: employeeError } = await supabase
    .from('employees')
    .select('*')
    .in('id', employeeIds);
  if (employeeError) {
    return NextResponse.json(
      { ok: false, error: employeeError.message },
      { status: 500 }
    );
  }
  const employeeById = new Map(
    (employeeRows ?? []).map((employee) => [
      (employee as Employee).id,
      employee as Employee,
    ])
  );

  const { data: existingRows, error: existingError } = await supabase
    .from('notifications')
    .select('dedupe_key')
    .like('dedupe_key', 'contract-renewal:%');
  if (existingError) {
    return NextResponse.json(
      { ok: false, error: existingError.message },
      { status: 500 }
    );
  }
  const existingKeys = new Set(
    (existingRows ?? [])
      .map((row) => (row as { dedupe_key: string | null }).dedupe_key)
      .filter((key): key is string => Boolean(key))
  );

  let notified = 0;
  let skipped = 0;
  for (const plan of plans) {
    const alreadySent = [...existingKeys].some(
      (key) => key === plan.dedupeKey || key.startsWith(`${plan.dedupeKey}:`)
    );
    if (alreadySent) {
      skipped += 1;
      continue;
    }
    const employee = employeeById.get(plan.contract.employee_id);
    if (!employee) {
      skipped += 1;
      continue;
    }
    const name = employee.full_name ?? employee.email ?? 'An employee';
    try {
      await deliverToManagers({
        companyId: plan.contract.company_id,
        kind: 'contract_renewal',
        title: `Contract renewal due in ${plan.daysLeft} days`,
        body: `${name}'s contract ends on ${plan.contract.end_date}. The ${plan.threshold}-day renewal alert is due.`,
        dedupeKey: plan.dedupeKey,
        whatsapp: true,
      });
      await supabase
        .from('contracts')
        .update({ renewal_notified_at: new Date().toISOString() })
        .eq('id', plan.contract.id);
      notified += 1;
    } catch (error) {
      console.error('contract_renewal_notification_failed', error);
      skipped += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    planned: plans.length,
    notified,
    skipped,
  });
}
