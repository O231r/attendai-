import { NextResponse } from 'next/server';
import { createServer } from '@/lib/supabase/server';

/**
 * End today's break (FR-3.1/3.2). The database computes
 * the duration and flags over-60-minute breaks for the
 * manager.
 */
export async function POST() {
  try {
    const supabase = await createServer();
    const { data: auth, error: authError } =
      await supabase.auth.getUser();
    if (authError || !auth.user) {
      return NextResponse.json(
        { error: 'unauthorized' },
        { status: 401 }
      );
    }

    const { data, error } = await supabase.rpc('end_break');
    if (error) {
      return NextResponse.json(
        { error: (error as { message?: string }).message },
        { status: 400 }
      );
    }
    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { error: 'unexpected' },
      { status: 500 }
    );
  }
}
