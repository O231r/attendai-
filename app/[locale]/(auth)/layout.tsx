import { LanguageSwitcher } from '@/components/shared/LanguageSwitcher';

/**
 * Auth layout: centered card on the login/signup/reset
 * screens, with the language switch always reachable
 * (Arabic-first product — FR-1.1 / Section 1).
 */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="absolute top-4 end-4">
        <LanguageSwitcher />
      </div>
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}