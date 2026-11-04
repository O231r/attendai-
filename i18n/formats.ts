import type { IntlConfig } from 'next-intl';

/**
 * ICU placeholders written as `{count, number, num}` are formatted with the
 * active locale, and plain `ar` renders Latin digits in V8 while every money
 * and date column in this app renders Arabic-Indic ones through `ar-SA`.
 * Pinning the numbering system keeps one digit style per language.
 */
export function intlFormats(locale: string): IntlConfig['formats'] {
  return {
    number: {
      num: { numberingSystem: locale === 'ar' ? 'arab' : 'latn' },
    },
  };
}
