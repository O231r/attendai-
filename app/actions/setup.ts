'use server';

/**
 * Setup wizard server actions (FR-1.3).
 * Step 1 updates the company row created by the
 * `handle_new_user()` trigger; step 2 inserts the
 * first branch (geofence location).
 */
import { createServer } from '@/lib/supabase/server';
import { isUuid } from '@/lib/auth/routing';

export async function updateCompany(input: {
  id: string;
  name: string;
  name_ar: string | null;
  cr_number: string | null;
}) {
  if (!isUuid(input.id)) throw new Error('invalid_id');
  if (!input.name || input.name.trim().length === 0) {
    throw new Error('invalid_name');
  }

  // Editing company details is manager-only, and only for your
  // own company. RLS (`companies_update_managers`) enforces the
  // same rule in the database; checking here too gives a clear
  // error instead of an empty result from `.single()`.
  const supabase = await createServer();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('unauthorized');
  const { data: profile } = await supabase
    .from('employees')
    .select('role, company_id')
    .eq('id', user.id)
    .single();
  if (
    !profile ||
    profile.company_id !== input.id ||
    (profile.role !== 'owner' && profile.role !== 'manager')
  ) {
    throw new Error('forbidden');
  }
  const { data, error } = await supabase
    .from('companies')
    .update({
      name: input.name.trim(),
      name_ar: input.name_ar?.trim() || null,
      cr_number: input.cr_number?.trim() || null,
    })
    .eq('id', input.id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

export async function addBranch(input: {
  company_id: string;
  name: string;
  lat: number;
  lng: number;
  radius_m: number;
}) {
  if (!isUuid(input.company_id)) throw new Error('invalid_id');
  if (!input.name || input.name.trim().length === 0) {
    throw new Error('invalid_name');
  }
  if (
    !(input.lat >= -90 && input.lat <= 90) ||
    !(input.lng >= -180 && input.lng <= 180)
  ) {
    throw new Error('invalid_coordinates');
  }
  if (!(input.radius_m >= 50 && input.radius_m <= 10_000)) {
    throw new Error('invalid_radius');
  }

  const supabase = await createServer();
  const { data, error } = await supabase
    .from('branches')
    .insert({
      company_id: input.company_id,
      name: input.name.trim(),
      lat: input.lat,
      lng: input.lng,
      radius_m: input.radius_m,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * Edits an existing branch (Settings → Branches → Edit).
 * Scoped to the caller's company so an id from another tenant
 * matches nothing; the `branches_manage_managers` RLS policy
 * additionally requires a manager role. `qr_secret` is
 * deliberately untouched — printed branch QR codes keep working
 * after a rename or a geofence move.
 */
export async function updateBranch(input: {
  id: string;
  company_id: string;
  name: string;
  lat: number;
  lng: number;
  radius_m: number;
}) {
  if (!isUuid(input.id) || !isUuid(input.company_id)) {
    throw new Error('invalid_id');
  }
  if (!input.name || input.name.trim().length === 0) {
    throw new Error('invalid_name');
  }
  if (
    !(input.lat >= -90 && input.lat <= 90) ||
    !(input.lng >= -180 && input.lng <= 180)
  ) {
    throw new Error('invalid_coordinates');
  }
  if (!(input.radius_m >= 50 && input.radius_m <= 10_000)) {
    throw new Error('invalid_radius');
  }

  const supabase = await createServer();
  const { data, error } = await supabase
    .from('branches')
    .update({
      name: input.name.trim(),
      lat: input.lat,
      lng: input.lng,
      radius_m: input.radius_m,
    })
    .eq('id', input.id)
    .eq('company_id', input.company_id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}
