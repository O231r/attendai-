import { z } from 'zod';
import { NextResponse } from 'next/server';
import { createServer } from '@/lib/supabase/server';
import { deliverToManagers } from '@/lib/notifications/service';
import type { AttendanceLog, Employee } from '@/lib/supabase/types';

/**
 * Geo-fenced check-in (FR-2.x).
 *
 * All business rules are enforced by the `check_in()`
 * database function (Haversine distance, geofence radius,
 * GPS accuracy threshold, one-check-in-per-day, server
 * timestamp) — never trusted from the client.
 */
const CheckInSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy_m: z.number().min(0).max(10000),
  method: z.enum(['gps', 'qr', 'biometric', 'manual']),
  branch_id: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  try {
    const body = CheckInSchema.parse(await request.json());
    const supabase = await createServer();
    const { data: auth, error: authError } =
      await supabase.auth.getUser();
    if (authError || !auth.user) {
      return NextResponse.json(
        { error: 'unauthorized' },
        { status: 401 }
      );
    }

    const { data, error } = await supabase.rpc('check_in', {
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

    const log = data as AttendanceLog | null;
    if (log?.status === 'late') {
      const { data: employee } = await supabase
        .from('employees')
        .select('*')
        .eq('id', auth.user.id)
        .single();
      if (employee?.company_id) {
        void deliverToManagers({
          companyId: employee.company_id,
          kind: 'late_arrival',
          title: 'Late arrival',
          body: `${(employee as Employee).full_name ?? 'An employee'} checked in ${
            log.late_minutes ?? 0
          } minute(s) late.`,
          dedupeKey: `late-arrival:${log.id}`,
          whatsapp: true,
        }).catch((notificationError) => {
          console.error('late_notification_failed', notificationError);
        });
      }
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
