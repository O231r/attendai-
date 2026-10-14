import { NextResponse } from 'next/server';

/**
 * Health check for the login page reachability probe
 * and deployment smoke tests. Never exposes secrets.
 */
export async function GET() {
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  return NextResponse.json(
    { ok: true, supabase: configured, demo: !configured },
    {
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
