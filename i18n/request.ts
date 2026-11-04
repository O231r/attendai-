import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';
import { intlFormats } from './formats';

/**
 * Per-request i18n configuration. This module is
 * aliased as `next-intl/config` by the Next.js plugin
 * (see next.config.ts), so its DEFAULT export must be
 * the getRequestConfig function.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = (await requestLocale) ?? routing.defaultLocale;
  const locale = routing.locales.includes(
    requested as (typeof routing.locales)[number]
  )
    ? requested
    : routing.defaultLocale;

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
    formats: intlFormats(locale),
  };
});