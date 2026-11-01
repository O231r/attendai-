'use server';

/**
 * AI features server actions (AI Features Spec §0.1.1, §0.3).
 *
 * RLS already keeps non-managers out of these tables; the role check
 * here is defense in depth plus stable machine keys for the UI
 * (ATTENDAI_SPEC.md Section 8, bug #1).
 */
import { revalidatePath } from 'next/cache';
import { createServer } from '@/lib/supabase/server';
import { getMyProfile } from '@/lib/data/live.server';
import { isManagerRole, isUuid } from '@/lib/auth/routing';
import type { AiFeatureCode, AiFlagStatus } from '@/lib/ai/rules';
import { AI_FEATURE_CODES } from '@/lib/ai/rules';

const REVIEW_STATUSES: AiFlagStatus[] = ['reviewed', 'dismissed', 'confirmed'];

export async function reviewAiFlagAction(input: {
  flagId: string;
  status: AiFlagStatus;
  note?: string | null;
}) {
  if (!isUuid(input.flagId)) throw new Error('invalid_id');
  if (!REVIEW_STATUSES.includes(input.status)) {
    throw new Error('invalid_status');
  }
  const profile = await getMyProfile();
  if (!profile?.company_id || !isManagerRole(profile.role)) {
    throw new Error('forbidden');
  }

  const supabase = await createServer();
  const { error } = await supabase
    .from('ai_flags')
    .update({
      status: input.status,
      reviewed_by: profile.id,
      reviewed_at: new Date().toISOString(),
      reviewer_note: input.note?.trim() ? input.note.trim() : null,
    })
    .eq('id', input.flagId)
    .eq('company_id', profile.company_id)
    .eq('status', 'open');
  if (error) throw new Error(error.message);
  revalidatePath('/ai');
}

export async function setAiFeatureAction(input: {
  feature: AiFeatureCode;
  enabled: boolean;
}) {
  if (!AI_FEATURE_CODES.includes(input.feature)) {
    throw new Error('invalid_feature');
  }
  const profile = await getMyProfile();
  if (!profile?.company_id || !isManagerRole(profile.role)) {
    throw new Error('forbidden');
  }

  const supabase = await createServer();
  const { error } = await supabase.from('ai_settings').upsert({
    company_id: profile.company_id,
    feature_code: input.feature,
    enabled: input.enabled,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  revalidatePath('/ai');
}
