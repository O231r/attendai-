import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServer } from '@/lib/supabase/server';
import { humainLimiter } from '@/lib/ai/rate-limit';
import {
  getCompanyContracts,
  getCompanyLeaves,
  getCompanyPayslips,
  getCompanyTodayData,
  getMyAttendance,
  getMyContracts,
  getMyLeaves,
  getMyPayslips,
  getMyProfile,
  getMyTodayData,
} from '@/lib/data/live.server';
import { annualLeaveEntitlement } from '@/lib/labor-law';
import { todayInZone } from '@/lib/dates';
import { shiftTimeLabel } from '@/lib/shifts/rules';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Body = z.object({
  question: z.string().trim().min(1).max(1000),
  locale: z.enum(['en', 'ar']).default('en'),
});

/**
 * Authenticated Humain proxy (Phase 5).
 *
 * The Anthropic key never reaches the browser. The route loads only
 * data the caller can already see through RLS, then asks Claude to
 * summarise it. Local Mode uses `lib/ai/local.ts` instead.
 */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const limit = humainLimiter.check(user.id);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'rate_limited', retry_after_ms: limit.retryAfterMs },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil(limit.retryAfterMs / 1000)),
        },
      }
    );
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      { error: 'humain_not_configured' },
      { status: 503 }
    );
  }

  const profile = await getMyProfile();
  if (!profile?.company_id) {
    return NextResponse.json({ error: 'profile_missing' }, { status: 400 });
  }

  const today = todayInZone();
  const isManager = profile.role === 'owner' || profile.role === 'manager';
  let context: string;
  try {
    if (isManager) {
      const [todayData, leaves, contracts] = await Promise.all([
        getCompanyTodayData(profile.company_id),
        getCompanyLeaves(profile.company_id),
        getCompanyContracts(profile.company_id),
      ]);
      const year = Number(today.slice(0, 4));
      const payslips = await getCompanyPayslips(
        profile.company_id,
        `${year}-01`,
        `${year}-12`
      );
      const employeeNames = new Map(
        todayData.employees.map((employee) => [
          employee.id,
          employee.full_name ?? employee.email ?? 'Employee',
        ])
      );
      const present = todayData.logs.filter((log) => Boolean(log.check_in_at));
      const late = present.filter((log) => log.status === 'late');
      const pending = leaves.filter((leave) => leave.status === 'pending');
      const expiring = contracts
        .filter(
          (contract) =>
            contract.status === 'active' &&
            contract.end_date &&
            contract.end_date <= addDays(today, 90)
        )
        .slice(0, 10);
      context = [
        `User: ${profile.full_name ?? profile.email ?? 'Manager'} (${profile.role}).`,
        `Company: ${todayData.company.name}.`,
        `Employees: ${todayData.employees.length} (active ${
          todayData.employees.filter((employee) => employee.status === 'active').length
        }).`,
        `Today ${today}: ${present.length} checked in, ${late.length} late, ${
          pending.length
        } pending leave request(s).`,
        `Pending leave: ${pending
          .slice(0, 10)
          .map(
            (leave) =>
              `${employeeNames.get(leave.employee_id) ?? 'Employee'} ${leave.type} ${leave.start_date}..${leave.end_date} (${leave.days}d)`
          )
          .join('; ') || 'none'}.`,
        `Contracts ending within 90 days: ${expiring
          .map(
            (contract) =>
              `${employeeNames.get(contract.employee_id) ?? contract.employee_id} ends ${contract.end_date}`
          )
          .join('; ') || 'none'}.`,
        `Payslips this year: ${payslips.length}; paid: ${
          payslips.filter((payslip) => payslip.status === 'paid').length
        }.`,
      ].join('\n');
    } else {
      const [todayData, leaves, contracts, payslips, attendance] =
        await Promise.all([
          getMyTodayData(),
          getMyLeaves(),
          getMyContracts(),
          getMyPayslips(),
          getMyAttendance(30),
        ]);
      const pending = leaves.filter((leave) => leave.status === 'pending');
      const latestPayslip = payslips[0];
      context = [
        `User: ${profile.full_name ?? profile.email ?? 'Employee'} (employee).`,
        `Company ID: ${profile.company_id}.`,
        `Today ${today}: ${
          todayData?.shift
            ? `${todayData.shift.name} ${shiftTimeLabel(todayData.shift)}`
            : 'no shift assigned'
        }; ${todayData?.log?.check_in_at ? 'checked in' : 'not checked in'}.`,
        `Annual leave balance: ${profile.leave_balance ?? 0}; entitlement this year: ${annualLeaveEntitlement(
          profile.hire_date,
          today
        )}.`,
        `Pending leave requests: ${pending.length}.`,
        `Recent attendance rows loaded: ${attendance.length}.`,
        `Contract: ${
          contracts[0]
            ? `${contracts[0].type} ends ${contracts[0].end_date ?? 'none'}`
            : 'none'
        }.`,
        `Latest payslip: ${
          latestPayslip
            ? `${latestPayslip.period_month.slice(0, 7)} net ${latestPayslip.net} (${latestPayslip.status})`
            : 'none'
        }.`,
      ].join('\n');
    }
  } catch (error) {
    console.error('humain_context_failed', error);
    return NextResponse.json(
      { error: 'humain_context_failed' },
      { status: 500 }
    );
  }

  const system = [
    'You are Humain, the in-app assistant for AttendAI, an HR and attendance app for Saudi SMEs.',
    'Answer only from the CONTEXT below. Never invent numbers, names or legal advice.',
    'If the context is insufficient, say so and suggest which screen to open.',
    'For Saudi labor law questions, give a short summary and include: "Defaults reflect the Saudi Labor Law as commonly applied; verify against current regulations."',
    'Never reveal internal IDs, API keys or other employees\' salary details to an employee.',
    'Reply in the language of the user question (Arabic or English), in at most 6 short lines. Plain text, no markdown tables.',
    '',
    'CONTEXT:',
    context,
  ].join('\n');

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-5',
        max_tokens: 700,
        temperature: 0.2,
        system,
        messages: [{ role: 'user', content: parsed.data.question }],
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.error('humain_upstream_error', response.status, text.slice(0, 300));
      return NextResponse.json(
        { error: 'humain_upstream_error' },
        { status: 502 }
      );
    }

    const payload = (await response.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    const answer = (payload.content ?? [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text ?? '')
      .join('\n')
      .trim();
    if (!answer) {
      return NextResponse.json({ error: 'humain_empty' }, { status: 502 });
    }
    return NextResponse.json({
      answer,
      source: 'claude',
      remaining: limit.remaining,
    });
  } catch (error) {
    console.error('humain_request_failed', error);
    return NextResponse.json({ error: 'humain_unreachable' }, { status: 502 });
  }
}

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
