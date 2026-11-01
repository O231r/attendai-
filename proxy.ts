import createMiddleware from 'next-intl/middleware';
import { createServerClient } from '@supabase/ssr';
import type { NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const intlMiddleware = createMiddleware(routing);

/**
 * Proxy (Next 16 renamed `middleware` → `proxy`).
 *
 * 1. Locale negotiation + redirect (next-intl).
 * 2. Supabase session cookie refresh when Live Mode is
 *    configured. In Demo Mode (no env vars) this is skipped
 *    so the app never touches Supabase (Spec Section 6).
 */
export default async function proxy(request: NextRequest) {
  const response = intlMiddleware(request);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return response;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  try {
    await supabase.auth.getSession();
  } catch {
    // Auth refresh is best-effort; the page-level guards handle
    // expired sessions. Never break a request here.
  }

  return response;
}

export const config = {
  // Skip API routes, Next internals, and any asset path (a dot
  // in the segment). sw.js/manifest must stay unredirected: SW
  // registration refuses scripts served behind a redirect.
  matcher: ['/((?!api|_next|.*\\..).*)'],
};