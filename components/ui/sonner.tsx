'use client';

import { Toaster as SonnerToaster } from 'sonner';
import { useLocale } from 'next-intl';

export function Toaster() {
  // next-intl has no useDirection — derive from the locale
  const locale = useLocale();
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  return (
    <SonnerToaster
      position={dir === 'rtl' ? 'top-left' : 'top-right'}
      dir={dir}
      richColors
      closeButton
      toastOptions={{
        classNames: {
          toast: '!rounded-xl font-bold',
          description: '!text-muted font-normal',
        },
      }}
    />
  );
}
