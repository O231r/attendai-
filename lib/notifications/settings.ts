/**
 * Notification preferences and event names (Phase 5).
 *
 * Preferences live inside `companies.settings.notifications` so
 * enabling a new event does not require a migration. The same
 * defaults are used by Local Mode and Live Mode.
 */
import type { Company, Json } from '@/lib/supabase/types';

export const NOTIFICATION_KINDS = [
  'leave_request',
  'leave_decision',
  'contract_renewal',
  'shift_reminder',
  'payslip_ready',
  'late_arrival',
  'break_over',
  'absence_alert',
  'system',
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface NotificationSettings {
  whatsapp: boolean;
  leave: boolean;
  contracts: boolean;
  shifts: boolean;
  payslips: boolean;
  late: boolean;
  breaks: boolean;
  absence: boolean;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  whatsapp: false,
  leave: true,
  contracts: true,
  shifts: true,
  payslips: true,
  late: true,
  breaks: true,
  absence: true,
};

const SETTING_BY_KIND: Record<Exclude<NotificationKind, 'system'>, keyof NotificationSettings> = {
  leave_request: 'leave',
  leave_decision: 'leave',
  contract_renewal: 'contracts',
  shift_reminder: 'shifts',
  payslip_ready: 'payslips',
  late_arrival: 'late',
  break_over: 'breaks',
  absence_alert: 'absence',
};

function settingsObject(value: Json | null | undefined): Record<string, Json> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, Json>)
    : {};
}

export function readNotificationSettings(
  company: Pick<Company, 'settings'> | null | undefined
): NotificationSettings {
  const root = settingsObject(company?.settings);
  const raw = settingsObject(root.notifications ?? null);
  const settings = { ...DEFAULT_NOTIFICATION_SETTINGS };
  for (const key of Object.keys(settings) as (keyof NotificationSettings)[]) {
    if (typeof raw[key] === 'boolean') settings[key] = raw[key] as boolean;
  }
  return settings;
}

export function writeNotificationSettings(
  company: Pick<Company, 'settings'>,
  settings: NotificationSettings
): Json {
  const root = settingsObject(company.settings);
  return { ...root, notifications: { ...settings } };
}

/** Is this kind allowed by the company's preferences? */
export function notificationEnabled(
  company: Pick<Company, 'settings'> | null | undefined,
  kind: NotificationKind
): boolean {
  if (kind === 'system') return true;
  const settings = readNotificationSettings(company);
  if (!settings[SETTING_BY_KIND[kind]]) return false;
  return true;
}

export function notificationSettingKey(
  kind: NotificationKind
): keyof NotificationSettings {
  return kind === 'system' ? 'whatsapp' : SETTING_BY_KIND[kind];
}
