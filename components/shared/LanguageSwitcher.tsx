'use client';

import { usePathname, useRouter } from '@/lib/navigation';
import { useLocale } from 'next-intl';
import { Languages } from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
import { cn } from '@/lib/utils';

/**
 * Runtime RTL/LTR switch (Spec Section 1 differentiator).
 * Switches the locale, which flips `dir` on <html> via
 * the root layout.
 */
export function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const switchTo = (next: string) => {
    setOpen(false);
    router.replace(pathname, { locale: next });
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold text-muted transition-colors hover:bg-raised hover:text-ink"
        aria-label="Language"
      >
        <Languages className="h-4.5 w-4.5" />
        <span className="uppercase">{locale}</span>
      </button>
      {open ? (
        <div className="absolute end-0 top-full z-50 mt-1 w-32 overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
          <button
            onClick={() => switchTo('ar')}
            className={cn(
              'flex w-full items-center justify-between px-3.5 py-2.5 text-sm font-semibold transition-colors hover:bg-raised',
              locale === 'ar' ? 'text-ink' : 'text-muted'
            )}
          >
            العربية
            {locale === 'ar' ? <span>●</span> : null}
          </button>
          <button
            onClick={() => switchTo('en')}
            className={cn(
              'flex w-full items-center justify-between px-3.5 py-2.5 text-sm font-semibold transition-colors hover:bg-raised',
              locale === 'en' ? 'text-ink' : 'text-muted'
            )}
          >
            English
            {locale === 'en' ? <span>●</span> : null}
          </button>
        </div>
      ) : null}
    </div>
  );
}
