import { z } from 'zod';
import { NextResponse } from 'next/server';
import { createInvitedUser } from '@/lib/auth/invite.server';
import { createServer, createServiceRoleClient } from '@/lib/supabase/server';

/**
 * Employee invite (FR-1.4).
 *
 * SERVER ONLY — uses the service role key, which never
 * reaches the browser (Section 8, bug #3). Invited users
 * are attached to the caller's company through a server-written
 * pending_invites row (see lib/auth/invite.server.ts).
 */
const InviteSchema = z.object({
  emails: z
    .array(z.string().email())
    .min(1)
    .max(20),
});

export async function POST(request: Request) {
  try {
    const body = InviteSchema.parse(await request.json());

    // Only a signed-in owner/manager may invite, and only into
    // their own company (never one named in the request).
    const session = await createServer();
    const {
      data: { user },
    } = await session.auth.getUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    }
    const { data: me } = await session
      .from('employees')
      .select('role, company_id, status')
      .eq('id', user.id)
      .single();
    if (
      !me?.company_id ||
      me.status !== 'active' ||
      (me.role !== 'owner' && me.role !== 'manager')
    ) {
      return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
    }

    const supabase = createServiceRoleClient();

    const results: {
      email: string;
      ok: boolean;
      error?: string;
    }[] = [];

    for (const email of body.emails) {
      try {
        const { error } = await createInvitedUser(supabase, me.company_id, email);
        if (error) throw error;
        results.push({ email, ok: true, error: undefined });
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
