'use client';

/**
 * Personal 12h/24h display preference for this device.
 * Stored in localStorage (see lib/timeFormat); "Automatic" keeps
 * the locale default the app had before the toggle existed.
 */
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import {
  readTimeFormatPref,
  writeTimeFormatPref,
  type TimeFormatPref,
} from '@/lib/timeFormat';

const OPTIONS: {
  value: TimeFormatPref | null;
  labelKey: 'timeFormatAuto' | 'timeFormat12' | 'timeFormat24';
}[] = [
  { value: null, labelKey: 'timeFormatAuto' },
  { value: '12h', labelKey: 'timeFormat12' },
  { value: '24h', labelKey: 'timeFormat24' },
];

export function TimeFormatToggle() {
  const t = useTranslations('settings');
  const [pref, setPref] = useState<TimeFormatPref | null>(null);

  useEffect(() => {
    setPref(readTimeFormatPref());
  }, []);

  function select(next: TimeFormatPref | null) {
    setPref(next);
    writeTimeFormatPref(next);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm font-bold text-ink">{t('timeFormat')}</span>
      <div className="flex gap-1" role="group" aria-label={t('timeFormat')}>
        {OPTIONS.map((option) => {
          const active = pref === option.value;
          return (
            <button
              key={option.labelKey}
              type="button"
              aria-pressed={active}
              onClick={() => select(option.value)}
              className={cn(
                'inline-flex min-h-11 items-center rounded-full px-3 py-1.5 text-13 font-bold transition active:scale-[0.97]',
                active
                  ? 'bg-gradient-to-b from-brand-500 to-brand-600 text-on-primary'
                  : 'border border-rule text-muted hover:text-ink'
              )}
            >
              {t(option.labelKey)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
