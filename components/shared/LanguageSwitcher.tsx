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
        className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-100"
        aria-label="Language"
      >
        <Languages className="h-4.5 w-4.5" />
        <span className="uppercase">{locale}</span>
      </button>
      {open ? (
        <div className="absolute end-0 top-full z-50 mt-1 w-32 overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-xl shadow-slate-200/60">
          <button
            onClick={() => switchTo('ar')}
            className={cn(
              'flex w-full items-center justify-between px-4 py-2.5 text-sm font-semibold transition hover:bg-brand-50',
              locale === 'ar' ? 'text-brand-700' : 'text-slate-600'
            )}
          >
            العربية
            {locale === 'ar' ? <span>●</span> : null}
          </button>
          <button
            onClick={() => switchTo('en')}
            className={cn(
              'flex w-full items-center justify-between px-4 py-2.5 text-sm font-semibold transition hover:bg-brand-50',
              locale === 'en' ? 'text-brand-700' : 'text-slate-600'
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
