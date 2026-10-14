import { z } from 'zod';
import { NextResponse } from 'next/server';
import { createServer } from '@/lib/supabase/server';

/**
 * Geo-fenced check-out (FR-2.x). Same server-side
 * validation as check-in, plus "must be checked in".
 */
const CheckOutSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy_m: z.number().min(0).max(10000),
  method: z.enum(['gps', 'qr', 'biometric', 'manual']),
  branch_id: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  try {
    const body = CheckOutSchema.parse(await request.json());
    const supabase = await createServer();
    const { data: auth, error: authError } =
      await supabase.auth.getUser();
    if (authError || !auth.user) {
      return NextResponse.json(
        { error: 'unauthorized' },
        { status: 401 }
      );
    }

    const { data, error } = await supabase.rpc('check_out', {
      p_lat: body.lat,
      p_lng: body.lng,
      p_accuracy_m: body.accuracy_m,
      p_method: body.method,
      p_branch_id: body.branch_id ?? null,
    });

    if (error) {
      return NextResponse.json(
        { error: (error as { message?: string }).message },
        { status: 400 }
      );
    }
    return NextResponse.json(data);
  } catch (e) {
    if (e instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'invalid_input', issues: e.issues },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: 'unexpected' },
      { status: 500 }
    );
  }
}
