/**
 * Notification delivery (Phase 5). SERVER ONLY.
 *
 * In-app rows are written with the service-role client because the
 * notifications table deliberately has no INSERT policy: a browser
 * must never be able to forge a message from a manager or the
 * system. Every helper here is called only after the caller has
 * authorized the action.
 *
 * WhatsApp is optional. When the token/phone id are absent the
 * message is skipped with a status instead of failing the business
 * action. When they are present, the Cloud API is called and the
 * outcome is logged on a `channel='whatsapp'` notification row.
 */
import { createServiceRoleClient } from '@/lib/supabase/server';
import type {
  Company,
  Employee,
  NotificationRow,
} from '@/lib/supabase/types';
import {
  notificationEnabled,
  readNotificationSettings,
  type NotificationKind,
} from './settings';

export interface NotificationInput {
  companyId: string;
  employeeId: string | null;
  kind: NotificationKind;
  title: string;
  body: string;
  dedupeKey?: string | null;
  /** WhatsApp is only attempted when the caller wants it. */
  whatsapp?: boolean;
}

export interface DeliveryResult {
  inApp: boolean;
  whatsapp: 'sent' | 'disabled' | 'opted_out' | 'not_configured' | 'failed' | 'skipped';
  error?: string;
}

function admin() {
  return createServiceRoleClient();
}

function recipientKey(base: string | null | undefined, employeeId: string): string | null {
  if (!base) return null;
  return `${base}:${employeeId}`;
}

function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return null;
  if (digits.startsWith('966')) return `+${digits}`;
  if (digits.startsWith('0')) return `+966${digits.slice(1)}`;
  if (digits.startsWith('5')) return `+966${digits}`;
  return `+${digits}`;
}

export function whatsAppConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID
  );
}

export async function sendWhatsAppText(input: {
  to: string;
  title: string;
  body: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!whatsAppConfigured()) {
    return { ok: false, error: 'not_configured' };
  }
  const phoneId = process.env.WHATSAPP_PHONE_ID!;
  const token = process.env.WHATSAPP_TOKEN!;
  const to = normalizePhone(input.to);
  if (!to) return { ok: false, error: 'invalid_phone' };

  const endpoint = `https://graph.facebook.com/v20.0/${encodeURIComponent(
    phoneId
  )}/messages`;

  // If a template is configured, use it (business-initiated messages
  // outside the 24-hour customer-service window must use a template).
  // Otherwise send plain text, which works for replies and for
  // numbers that have messaged the business recently.
  const template = process.env.WHATSAPP_TEMPLATE_NAME;
  const language = process.env.WHATSAPP_TEMPLATE_LANGUAGE ?? 'en';
  const payload = template
    ? {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: template,
          language: { code: language },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: input.title },
                { type: 'text', text: input.body },
              ],
            },
          ],
        },
      }
    : {
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { preview_url: false, body: `${input.title}\n${input.body}` },
      };

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return {
        ok: false,
        error: `whatsapp_http_${response.status}${
          text ? `: ${text.slice(0, 180)}` : ''
        }`,
      };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: (error as Error).message.slice(0, 180),
    };
  }
}

async function existingDedupe(key: string | null): Promise<boolean> {
  if (!key) return false;
  const { data, error } = await admin()
    .from('notifications')
    .select('id')
    .eq('dedupe_key', key)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

async function insertInApp(
  input: NotificationInput,
  employeeId: string,
  key: string | null
): Promise<boolean> {
  if (await existingDedupe(key)) return false;
  const { error } = await admin().from('notifications').insert({
    company_id: input.companyId,
    employee_id: employeeId,
    channel: 'in_app',
    kind: input.kind,
    title: input.title,
    body: input.body,
    dedupe_key: key,
    read_at: null,
    sent_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  return true;
}

/**
 * Deliver one event to one employee.
 *
 * `company` is passed in by callers that already loaded it; when it
 * is omitted the helper fetches it once. Preferences and the
 * employee's opt-out are checked before any WhatsApp call.
 */
export async function deliverToEmployee(input: {
  employee: Pick<
    Employee,
    'id' | 'company_id' | 'phone' | 'full_name' | 'whatsapp_opt_out'
  >;
  company?: Pick<Company, 'id' | 'settings'> | null;
  kind: NotificationKind;
  title: string;
  body: string;
  dedupeKey?: string | null;
  whatsapp?: boolean;
  /** Set false when an SQL trigger/RPC already created the in-app row. */
  inApp?: boolean;
}): Promise<DeliveryResult> {
  const company =
    input.company ??
    (await admin()
      .from('companies')
      .select('id,settings')
      .eq('id', input.employee.company_id ?? '')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) throw new Error(error.message);
        return data as Pick<Company, 'id' | 'settings'> | null;
      }));

  if (!notificationEnabled(company, input.kind)) {
    return { inApp: false, whatsapp: 'skipped' };
  }

  const key = recipientKey(input.dedupeKey, input.employee.id);
  const inApp =
    input.inApp === false
      ? false
      : await insertInApp(
          {
            companyId: company?.id ?? input.employee.company_id ?? '',
            employeeId: input.employee.id,
            kind: input.kind,
            title: input.title,
            body: input.body,
            dedupeKey: key,
          },
          input.employee.id,
          key
        );

  let whatsapp: DeliveryResult['whatsapp'] = 'skipped';
  let error: string | undefined;
  const settings = readNotificationSettings(company);
  const wantsWhatsApp =
    (input.whatsapp ?? true) && settings.whatsapp && whatsAppConfigured();

  if (input.whatsapp !== false && settings.whatsapp) {
    if (input.employee.whatsapp_opt_out) {
      whatsapp = 'opted_out';
    } else if (!whatsAppConfigured()) {
      whatsapp = 'not_configured';
    } else if (!input.employee.phone) {
      whatsapp = 'failed';
      error = 'missing_phone';
    } else if (wantsWhatsApp) {
      const whatsappKey = key ? `${key}:whatsapp` : null;
      if (whatsappKey && (await existingDedupe(whatsappKey))) {
        whatsapp = 'skipped';
      } else {
        const result = await sendWhatsAppText({
          to: input.employee.phone,
          title: input.title,
          body: input.body,
        });
        whatsapp = result.ok ? 'sent' : 'failed';
        error = result.error;
        await admin().from('notifications').insert({
          company_id: company?.id ?? input.employee.company_id ?? '',
          employee_id: input.employee.id,
          channel: 'whatsapp',
          kind: input.kind,
          title: input.title,
          body: input.body,
          dedupe_key: whatsappKey,
          read_at: null,
          sent_at: result.ok ? new Date().toISOString() : null,
          delivery_error: result.ok ? null : result.error ?? null,
        });
      }
    }
  }

  return { inApp, whatsapp, error };
}

/** Deliver an event to every active manager/owner of a company. */
export async function deliverToManagers(input: {
  companyId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  dedupeKey?: string | null;
  whatsapp?: boolean;
}): Promise<DeliveryResult[]> {
  const { data, error } = await admin()
    .from('employees')
    .select('*')
    .eq('company_id', input.companyId)
    .in('role', ['owner', 'manager'])
    .eq('status', 'active');
  if (error) throw new Error(error.message);
  const managers = (data ?? []) as Employee[];
  if (managers.length === 0) return [];

  const { data: company } = await admin()
    .from('companies')
    .select('id,settings')
    .eq('id', input.companyId)
    .maybeSingle();

  return Promise.all(
    managers.map((manager) =>
      deliverToEmployee({
        employee: manager,
        company: company as Pick<Company, 'id' | 'settings'> | null,
        kind: input.kind,
        title: input.title,
        body: input.body,
        dedupeKey: input.dedupeKey,
        whatsapp: input.whatsapp,
      })
    )
  );
}

/** Load a single employee for a server-side event. */
export async function getEmployeeForNotification(
  employeeId: string
): Promise<Employee | null> {
  const { data, error } = await admin()
    .from('employees')
    .select('*')
    .eq('id', employeeId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Employee | null) ?? null;
}

/** Rows used by the notification center preview/tests. */
export function unreadCount(rows: NotificationRow[]): number {
  return rows.filter((row) => row.read_at === null).length;
}
