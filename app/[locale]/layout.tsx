import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { DemoProvider } from '@/lib/demo/context';
import { SessionProvider } from '@/lib/auth/session-context';
import { Toaster } from '@/components/ui/sonner';
import './globals.css';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as never)) {
    notFound();
  }
  setRequestLocale(locale);
  const messages = await getMessages();
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  return (
    <html
      lang={locale}
      dir={dir}
      className="h-full"
      data-scroll-behavior="smooth"
    >
      <head>
        {/* Fonts via <link> so builds work offline (docs/DECISIONS.md) */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <link
          rel="icon"
          href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='44' fill='%234f46e5'/%3E%3Ccircle cx='50' cy='50' r='20' fill='white'/%3E%3C/svg%3E"
        />
      </head>
      <body className="h-full font-sans">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <DemoProvider>
            <SessionProvider>{children}</SessionProvider>
          </DemoProvider>
          {/* Inside the provider — useLocale() needs intl context */}
          <Toaster />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
