/**
 * Typed navigation for next-intl 4.x.
 * `next-intl/navigation` no longer exports the
 * hooks directly — they come from createNavigation()
 * bound to the routing config.
 */
import { createNavigation } from 'next-intl/navigation';
import { routing } from '@/i18n/routing';

export const { Link, redirect, usePathname, useRouter } =
  createNavigation(routing);
