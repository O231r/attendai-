import { z } from 'zod';
import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/server';

/**
 * Employee invite (FR-1.4).
 *
 * SERVER ONLY — uses the service role key, which never
 * reaches the browser (Section 8, bug #3). Invited users
 * are attached to the company via `user_metadata`, and the
 * `handle_new_user()` trigger creates their `employees`
 * row with the correct `company_id`.
 */
const InviteSchema = z.object({
  company_id: z.string().uuid(),
  emails: z
    .array(z.string().email())
    .min(1)
    .max(20),
});

export async function POST(request: Request) {
  try {
    const body = InviteSchema.parse(await request.json());
    const supabase = createServiceRoleClient();

    const results: {
      email: string;
      ok: boolean;
      error?: string;
    }[] = [];

    for (const email of body.emails) {
      try {
        const { data, error } = await supabase.auth.admin.createUser({
          email,
          email_confirm: true,
          user_metadata: {
            company_id: body.company_id,
            role: 'employee',
          },
        });
        if (error) throw error;
        results.push({ email, ok: true, error: undefined });
        void data;
      } catch (e) {
        results.push({
          email,
          ok: false,
          error: (e as Error).message,
        });
      }
    }

    const allOk = results.every((r) => r.ok);
    return NextResponse.json(
      { ok: allOk, results },
      { status: allOk ? 200 : 207 }
    );
  } catch (e) {
    if (e instanceof z.ZodError) {
      return NextResponse.json(
        { ok: false, error: 'invalid_input', issues: e.issues },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { ok: false, error: 'unexpected' },
      { status: 500 }
    );
  }
}
