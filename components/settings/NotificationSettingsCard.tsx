'use client';

/**
 * Company notification preferences (Phase 5).
 *
 * `settings.whatsapp` is a switch, not a promise: when the WhatsApp
 * credentials are missing the service logs a skipped delivery and
 * the rest of the app still works.
 */
import { useState } from 'react';
import { useRouter } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { BellRing, MessageCircle, Save } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useDemo } from '@/lib/demo/context';
import { demoUpdateNotificationSettings } from '@/lib/demo/store';
import { saveNotificationSettings } from '@/app/actions/notifications';
import {
  readNotificationSettings,
  type NotificationSettings,
} from '@/lib/notifications/settings';
import type { Company } from '@/lib/supabase/types';

const FIELDS: Array<{
  key: keyof NotificationSettings;
  label: string;
  hint: string;
}> = [
  { key: 'leave', label: 'leave', hint: 'leaveHint' },
  { key: 'contracts', label: 'contracts', hint: 'contractsHint' },
  { key: 'shifts', label: 'shifts', hint: 'shiftsHint' },
  { key: 'payslips', label: 'payslips', hint: 'payslipsHint' },
  { key: 'late', label: 'late', hint: 'lateHint' },
  { key: 'breaks', label: 'breaks', hint: 'breaksHint' },
  { key: 'absence', label: 'absence', hint: 'absenceHint' },
];

export function NotificationSettingsCard({
  mode,
  company,
  whatsappConfigured,
}: {
  mode: 'demo' | 'live';
  company: Company;
  whatsappConfigured: boolean;
}) {
  const t = useTranslations('notificationSettings');
  const router = useRouter();
  const { refreshDemo } = useDemo();
  const [settings, setSettings] = useState<NotificationSettings>(() =>
    readNotificationSettings(company)
  );
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      if (mode === 'demo') {
        demoUpdateNotificationSettings(settings);
        refreshDemo();
      } else {
        await saveNotificationSettings(settings);
        router.refresh();
      }
      toast.success(t('saved'));
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BellRing className="h-4 w-4 text-brand-500" />
          {t('title')}
        </CardTitle>
        <Badge variant={whatsappConfigured ? 'success' : 'default'}>
          <MessageCircle className="h-3 w-3" />
          {whatsappConfigured ? t('whatsappReady') : t('whatsappMissing')}
        </Badge>
      </CardHeader>

      <div className="space-y-4">
        <label className="flex items-start justify-between gap-4 rounded-2xl border border-line p-3">
          <span>
            <span className="block text-sm font-bold text-ink">
              {t('whatsapp')}
            </span>
            <span className="mt-0.5 block text-13 text-muted">
              {whatsappConfigured ? t('whatsappHint') : t('whatsappUnavailable')}
            </span>
          </span>
          <input
            type="checkbox"
            checked={settings.whatsapp}
            onChange={(event) =>
              setSettings((value) => ({
                ...value,
                whatsapp: event.target.checked,
              }))
            }
            className="mt-1 h-6 w-11 shrink-0 cursor-pointer appearance-none relative rounded-full bg-control transition-colors checked:bg-gradient-to-r checked:from-brand-500 checked:to-brand-600 after:absolute after:top-0.5 after:start-0.5 after:h-5 after:w-5 after:rounded-full after:bg-surface after:transition-transform after:content-[''] checked:after:translate-x-5 rtl:checked:after:-translate-x-5"
            aria-label={t('whatsapp')}
          />
        </label>

        <div className="grid gap-2 sm:grid-cols-2">
          {FIELDS.map((field) => (
            <label
              key={field.key}
              className="flex items-start justify-between gap-3 rounded-2xl bg-raised p-3"
            >
              <span>
                <span className="block text-sm font-semibold text-ink">
                  {t(field.label)}
                </span>
                <span className="mt-0.5 block text-13 text-muted">
                  {t(field.hint)}
                </span>
              </span>
              <input
                type="checkbox"
                checked={settings[field.key]}
                onChange={(event) =>
                  setSettings((value) => ({
                    ...value,
                    [field.key]: event.target.checked,
                  }))
                }
                className="mt-1 h-6 w-11 shrink-0 cursor-pointer appearance-none relative rounded-full bg-control transition-colors checked:bg-gradient-to-r checked:from-brand-500 checked:to-brand-600 after:absolute after:top-0.5 after:start-0.5 after:h-5 after:w-5 after:rounded-full after:bg-surface after:transition-transform after:content-[''] checked:after:translate-x-5 rtl:checked:after:-translate-x-5"
                aria-label={t(field.label)}
              />
            </label>
          ))}
        </div>

        <div className="flex justify-end">
          <Button type="button" onClick={() => void save()} loading={busy}>
            <Save className="h-4 w-4" />
            {t('save')}
          </Button>
        </div>
      </div>
    </Card>
  );
}
