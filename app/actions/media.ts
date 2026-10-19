'use server';

/**
 * Profile media (FR-7.2 / company branding).
 *
 * Live Mode uploads to Supabase Storage with the *user's own*
 * session — never the service role — and storage RLS decides
 * what may be written. The client sends an already-downscaled
 * data URL (see lib/images.ts), so these stay small.
 *
 * Demo Mode never reaches this file: the client writes straight
 * into the local store instead.
 */
import { createServer } from '@/lib/supabase/server';

const AVATAR_BUCKET = 'avatars';
const LOGO_BUCKET = 'company-logos';
const MAX_BYTES = 600 * 1024; // ~256px JPEG

function parseDataUrl(dataUrl: string): { base64: string; mime: string } {
  const match = /^data:(image\/(png|jpeg|webp));base64,([\s\S]+)$/.exec(
    dataUrl
  );
  if (!match) throw new Error('unsupported_file_type');
  return { mime: match[1], base64: match[3] };
}

function extensionFor(mime: string): string {
  return mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
}

/** Uploads the signed-in employee's own avatar. */
export async function uploadAvatar(dataUrl: string): Promise<string> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('unauthorized');

  const { base64, mime } = parseDataUrl(dataUrl);
  const path = `${user.id}/avatar.${extensionFor(mime)}`;

  const { error: upErr } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, decodeBase64(base64), {
      contentType: mime,
      upsert: true,
      cacheControl: '3600',
    });
  if (upErr) throw new Error(upErr.message);

  const { data: profile, error: profErr } = await supabase
    .from('employees')
    .update({ avatar_url: path })
    .eq('id', user.id)
    .select('avatar_url')
    .single();
  if (profErr) throw new Error(profErr.message);

  return publicUrl(profile.avatar_url ?? path);
}

/**
 * Uploads a photo for SOMEONE ELSE's row.
 *
 * Refuses to touch another company's employee, and refuses to let
 * a non-manager use it at all — the check here is a UX guard, not
 * the security boundary. The real one is the RLS policy on
 * `employees`, which only lets a manager update their own company.
 */
export async function uploadAvatarFor(
  employeeId: string,
  dataUrl: string
): Promise<string> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('unauthorized');

  const { data: me } = await supabase
    .from('employees')
    .select('role, company_id')
    .eq('id', user.id)
    .single();
  if (!me || (me.role !== 'owner' && me.role !== 'manager')) {
    throw new Error('forbidden');
  }

  const { data: target } = await supabase
    .from('employees')
    .select('company_id')
    .eq('id', employeeId)
    .single();
  if (!target || target.company_id !== me.company_id) {
    throw new Error('forbidden');
  }

  const { base64, mime } = parseDataUrl(dataUrl);
  const path = `${employeeId}/avatar.${extensionFor(mime)}`;

  const { error: upErr } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, decodeBase64(base64), {
      contentType: mime,
      upsert: true,
      cacheControl: '3600',
    });
  if (upErr) throw new Error(upErr.message);

  await setAvatarPath(employeeId, path);
  return publicUrl(path);
}

/** Clears the photo on another employee's row. */
export async function clearAvatarFor(employeeId: string): Promise<void> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('unauthorized');

  const { data: me } = await supabase
    .from('employees')
    .select('role, company_id')
    .eq('id', user.id)
    .single();
  if (!me || (me.role !== 'owner' && me.role !== 'manager')) {
    throw new Error('forbidden');
  }
  await setAvatarPath(employeeId, null);
}

async function setAvatarPath(
  employeeId: string,
  path: string | null
): Promise<void> {
  const supabase = await createServer();
  const { error } = await supabase
    .from('employees')
    .update({ avatar_url: path })
    .eq('id', employeeId);
  if (error) throw new Error(error.message);
}

/** Uploads the company logo. RLS restricts this to managers. */
export async function uploadCompanyLogo(
  companyId: string,
  dataUrl: string
): Promise<string> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('unauthorized');

  const { base64, mime } = parseDataUrl(dataUrl);
  const path = `${companyId}/logo.${extensionFor(mime)}`;

  const { error: upErr } = await supabase.storage
    .from(LOGO_BUCKET)
    .upload(path, decodeBase64(base64), {
      contentType: mime,
      upsert: true,
      cacheControl: '3600',
    });
  if (upErr) throw new Error(upErr.message);

  const { error: compErr } = await supabase
    .from('companies')
    .update({ logo_url: path })
    .eq('id', companyId);
  if (compErr) throw new Error(compErr.message);

  return publicUrl(path);
}

/**
 * `companies.logo_url` and `employees.avatar_url` store a storage
 * PATH, not a full URL, so the project domain can change without
 * rewriting rows. This expands a path into its public URL.
 */
function publicUrl(path: string): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return path;
  return `${url}/storage/v1/object/public/${path.includes('/') ? path : `avatars/${path}`}`;
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (bytes.byteLength > MAX_BYTES) throw new Error('file_too_large');
  return bytes;
}