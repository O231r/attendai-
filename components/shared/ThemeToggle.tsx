'use client';

/**
 * Personal appearance preference for this device (light / dark /
 * automatic). Stored in localStorage (see lib/theme); "Automatic"
 * follows the OS setting, which is also the pre-toggle behaviour.
 */
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useThemePref, writeThemePref, type ThemePref } from '@/lib/theme';

const OPTIONS: {
  value: ThemePref | null;
  labelKey: 'themeAuto' | 'themeLight' | 'themeDark';
}[] = [
  { value: null, labelKey: 'themeAuto' },
  { value: 'light', labelKey: 'themeLight' },
  { value: 'dark', labelKey: 'themeDark' },
];

export function ThemeToggle() {
  const t = useTranslations('settings');
  const pref = useThemePref();

  function select(next: ThemePref | null) {
    writeThemePref(next);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm font-bold text-ink">{t('theme')}</span>
      <div className="flex gap-1" role="group" aria-label={t('theme')}>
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
