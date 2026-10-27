'use server';

/**
 * Notification-center and preference actions (Phase 5).
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createServer } from '@/lib/supabase/server';
import {
  readNotificationSettings,
  writeNotificationSettings,
  type NotificationSettings,
} from '@/lib/notifications/settings';

const Uuid = z.string().uuid();

export async function markNotificationRead(id: string): Promise<void> {
  const notificationId = Uuid.parse(id);
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('unauthorized');
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId);
  if (error) throw new Error(error.message);
  revalidatePath('/notifications');
  revalidatePath('/me/notifications');
}

export async function markAllNotificationsRead(): Promise<void> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('unauthorized');
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('employee_id', user.id)
    .is('read_at', null);
  if (error) throw new Error(error.message);
  revalidatePath('/notifications');
  revalidatePath('/me/notifications');
}

const SettingsInput = z.object({
  whatsapp: z.boolean(),
  leave: z.boolean(),
  contracts: z.boolean(),
  shifts: z.boolean(),
  payslips: z.boolean(),
  late: z.boolean(),
  breaks: z.boolean(),
});

export async function saveNotificationSettings(
  raw: NotificationSettings
): Promise<void> {
  const settings = SettingsInput.parse(raw);
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('unauthorized');

  const { data: profile, error: profileError } = await supabase
    .from('employees')
    .select('company_id,role')
    .eq('id', user.id)
    .single();
  if (profileError || !profile?.company_id) throw new Error('profile_missing');
  if (profile.role !== 'owner' && profile.role !== 'manager') {
    throw new Error('not_manager');
  }

  const { data: company, error: companyError } = await supabase
    .from('companies')
    .select('id,settings')
    .eq('id', profile.company_id)
    .single();
  if (companyError || !company) throw new Error('company_missing');

  const existing = readNotificationSettings(company);
  const { error } = await supabase
    .from('companies')
    .update({
      settings: writeNotificationSettings(company, {
        ...existing,
        ...settings,
      }),
    })
    .eq('id', company.id);
  if (error) throw new Error(error.message);
  revalidatePath('/settings');
}

export async function setWhatsappOptOut(optOut: boolean): Promise<void> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('unauthorized');
  const { error } = await supabase
    .from('employees')
    .update({ whatsapp_opt_out: Boolean(optOut) })
    .eq('id', user.id);
  if (error) throw new Error(error.message);
  revalidatePath('/me/profile');
  revalidatePath('/settings');
}
