'use server';

/**
 * Creating and editing contracts (FR-8.1, FR-8.3).
 *
 * The Saudi rules are re-applied here, on the server, because the
 * database is the boundary a client cannot argue with: a fixed
 * contract must have an end date, an indefinite one must not, and
 * probation stays inside the 90–180 day window the Labor Law
 * allows. The browser form enforces the same rules for the user's
 * benefit, not for security.
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createServer } from '@/lib/supabase/server';
import {
  normalizeEndDate,
  normalizeProbation,
  validateContract,
} from '@/lib/contracts/rules';

const ContractInput = z.object({
  id: z.string().uuid().nullable(),
  employee_id: z.string().uuid(),
  type: z.enum(['fixed', 'indefinite']),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  probation_days: z.number().int().min(0).max(3650).nullable(),
  status: z.enum(['active', 'expiring', 'expired', 'terminated']),
});

export type ContractInput = z.infer<typeof ContractInput>;

async function requireManager() {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('unauthorized');

  const { data: me } = await supabase
    .from('employees')
    .select('id, role, company_id')
    .eq('id', user.id)
    .single();
  if (!me || (me.role !== 'owner' && me.role !== 'manager')) {
    throw new Error('forbidden');
  }
  return { supabase, me };
}

export async function saveContract(raw: unknown): Promise<void> {
  const input = ContractInput.parse(raw);
  const { supabase, me } = await requireManager();

  // Re-derive rather than trust the client: an indefinite contract
  // must not carry an end date, and probation must fit inside
  // both the 90-180 day window and the contract itself.
  const end_date = normalizeEndDate(input.type, input.end_date);
  const probation_days = normalizeProbation(
    input.type,
    input.probation_days,
    input.start_date,
    end_date
  );

  const check = validateContract({
    employeeId: input.employee_id,
    type: input.type,
    startDate: input.start_date,
    endDate: end_date,
    probationDays: probation_days,
    status: input.status,
  });
  if (!check.ok) {
    // Report the first specific reason rather than a generic
    // failure, so the message on screen is actionable.
    throw new Error(
      {
        employee_required: 'errors.employee_required',
        start_date_required: 'errors.start_date_required',
        end_date_required: 'errors.end_date_required',
        end_before_start: 'errors.end_before_start',
        probation_out_of_range: 'errors.probation_out_of_range',
        indefinite_has_end: 'errors.indefinite_has_end',
        probation_exceeds_contract: 'errors.probation_exceeds_contract',
      }[check.problems[0]]
    );
  }

  if (input.id) {
    // No company_id in the UPDATE: RLS already restricts the row to
    // this manager's company, and a contract cannot be moved to
    // another employee or tenant by editing it.
    const { error } = await supabase
      .from('contracts')
      .update({
        type: input.type,
        start_date: input.start_date,
        end_date,
        probation_days,
        status: input.status,
      })
      .eq('id', input.id)
      .eq('company_id', me.company_id);
    if (error) throw new Error(error.message);
    revalidatePath('/contracts');
    return;
  }

  const { error } = await supabase.from('contracts').insert({
    company_id: me.company_id,
    employee_id: input.employee_id,
    type: input.type,
    start_date: input.start_date,
    end_date,
    probation_days,
    status: input.status,
  });
  if (error) throw new Error(error.message);
  revalidatePath('/contracts');
}