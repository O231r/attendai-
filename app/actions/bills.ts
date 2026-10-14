'use server';

/**
 * Finance bills server actions (FR-9.3).
 * The Finance page is a normal route — every button
 * here calls a defined handler (Section 8, bug #8).
 */
import { createServer } from '@/lib/supabase/server';
import { isUuid } from '@/lib/auth/routing';

export async function addBill(input: {
  title: string;
  category: string | null;
  amount: number;
  due_date: string | null;
}) {
  if (!input.title || input.title.trim().length === 0) {
    throw new Error('invalid_title');
  }
  if (!(input.amount > 0 && input.amount <= 100_000_000)) {
    throw new Error('invalid_amount');
  }

  const supabase = await createServer();
  const { data: auth, error: authError } =
    await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error('unauthorized');

  const { data: profile, error: profileError } =
    await supabase
      .from('employees')
      .select('company_id')
      .eq('id', auth.user.id)
      .single();
  if (profileError || !profile?.company_id) {
    throw new Error('profile_missing');
  }

  const { data, error } = await supabase
    .from('finance_bills')
    .insert({
      company_id: profile.company_id,
      title: input.title.trim(),
      category: input.category,
      amount: input.amount,
      due_date: input.due_date,
      status: 'unpaid',
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

export async function payBill(id: string) {
  if (!isUuid(id)) throw new Error('invalid_id');

  const supabase = await createServer();
  const { data, error } = await supabase
    .from('finance_bills')
    .update({ status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}
