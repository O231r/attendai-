'use server';

/**
 * Payroll write actions (FR-9.1).
 *
 * The state machine lives in the database (007_payroll.sql): draft
 * → approved → paid, never backwards. These actions only validate
 * the shape of the request and hand it over, so a client cannot
 * invent a transition the SQL refuses.
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createServer } from '@/lib/supabase/server';
import { deliverToEmployee } from '@/lib/notifications/service';
import type { Company, Employee, Payslip } from '@/lib/supabase/types';

const Period = z.string().regex(/^\d{4}-\d{2}-01$/, 'invalid_period');

const DraftRow = z.object({
  employee_id: z.string().uuid(),
  base: z.number().finite().min(0),
  allowances: z.number().finite().min(0),
  overtime: z.number().finite().min(0),
  deductions: z.number().finite().min(0),
  gosi_employee: z.number().finite().min(0),
  net: z.number().finite(),
  present_days: z.number().int().min(0).max(31),
  absent_days: z.number().int().min(0).max(31),
  unpaid_leave_days: z.number().int().min(0).max(31),
  overtime_hours: z.number().finite().min(0).max(744),
});

function refresh(): void {
  revalidatePath('/payroll');
  revalidatePath('/reports');
}

export async function savePayrollDraft(
  periodMonth: string,
  rows: unknown
): Promise<void> {
  const period = Period.parse(periodMonth);
  const parsed = z.array(DraftRow).max(5_000).parse(rows);

  const supabase = await createServer();
  const { error } = await supabase.rpc('save_payroll_draft', {
    p_period: period,
    p_rows: parsed,
  });
  if (error) throw new Error(error.message);
  refresh();
}

export async function approvePayslip(id: string): Promise<void> {
  const supabase = await createServer();
  const { error } = await supabase.rpc('set_payslip_status', {
    p_id: z.string().uuid().parse(id),
    p_status: 'approved',
  });
  if (error) throw new Error(error.message);
  refresh();
}

export async function payPayslip(id: string): Promise<void> {
  const supabase = await createServer();
  const { error } = await supabase.rpc('set_payslip_status', {
    p_id: z.string().uuid().parse(id),
    p_status: 'paid',
  });
  if (error) throw new Error(error.message);
  refresh();
}

export async function approvePayroll(periodMonth: string): Promise<void> {
  const supabase = await createServer();
  const { error } = await supabase.rpc('approve_payroll', {
    p_period: Period.parse(periodMonth),
  });
  if (error) throw new Error(error.message);
  refresh();
}

export async function payPayroll(periodMonth: string): Promise<void> {
  const period = Period.parse(periodMonth);
  const supabase = await createServer();
  const { error } = await supabase.rpc('pay_payroll', {
    p_period: period,
  });
  if (error) throw new Error(error.message);

  // In-app + WhatsApp "payslip ready" notifications. Best-effort so a
  // messaging outage never rolls back money that was already paid.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const [{ data: profile }, { data: payslips }] = await Promise.all([
      supabase
        .from('employees')
        .select('company_id')
        .eq('id', user.id)
        .single(),
      supabase
        .from('payslips')
        .select('*')
        .eq('period_month', period)
        .eq('status', 'paid'),
    ]);
    if (profile?.company_id) {
      const [{ data: company }, { data: employees }] = await Promise.all([
        supabase
          .from('companies')
          .select('id,settings')
          .eq('id', profile.company_id)
          .single(),
        supabase
          .from('employees')
          .select('*')
          .eq('company_id', profile.company_id),
      ]);
      const employeeById = new Map(
        ((employees ?? []) as Employee[]).map((employee) => [
          employee.id,
          employee,
        ])
      );
      for (const payslip of (payslips ?? []) as Payslip[]) {
        const employee = employeeById.get(payslip.employee_id);
        if (!employee) continue;
        void deliverToEmployee({
          employee,
          company: company as Pick<Company, 'id' | 'settings'> | null,
          kind: 'payslip_ready',
          title: 'Payslip paid',
          body: `Your payslip for ${payslip.period_month.slice(
            0,
            7
          )} is ready in AttendAI.`,
          dedupeKey: `payslip-paid:${payslip.id}`,
          whatsapp: true,
        }).catch((notificationError) => {
          console.error('payslip_notification_failed', notificationError);
        });
      }
    }
  }

  refresh();
}
