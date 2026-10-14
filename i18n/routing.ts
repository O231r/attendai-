import { defineRouting } from 'next-intl/routing';

/**
 * Shared routing config. Kept separate from
 * `i18n/request.ts` because the Next.js plugin reads
 * the request-config module (a function) as the
 * default export, while middleware / navigation / the
 * layout need the routing object.
 */
export const routing = defineRouting({
  locales: ['ar', 'en'],
  defaultLocale: 'ar',
});