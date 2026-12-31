'use client';

/**
 * Sign-up page (FR-1.1, FR-1.3).
 * The first owner signup creates the company + the
 * `employees` row via the `handle_new_user()` database
 * trigger — no client-side upsert (Section 8, bug #1).
 */
import { useState, type FormEvent } from 'react';
import { Link, useRouter } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Building2, Mail, UserRound, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSession } from '@/lib/auth/session-context';

function authErrorKey(error: unknown): string {
  const code = (error as { code?: string })?.code;
  const message = (error as { message?: string })?.message ?? '';
  if (code === 'email_exists' || /user already registered/i.test(message)) {
    return 'emailInUse';
  }
  if (
    (error as Error)?.name?.includes('Fetch') ||
    /fetch failed|network error/i.test(message)
  ) {
    return 'network';
  }
  return 'signupFailed';
}

export default function SignupPage() {
  const t = useTranslations('auth');
  const router = useRouter();
  const { signUp } = useSession();

  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [crNumber, setCrNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needConfirm, setNeedConfirm] = useState(false);

  async function handleSignup(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNeedConfirm(false);
    try {
      const { session } = await signUp(email, password, {
        role: 'owner',
        full_name: fullName,
        company_name: companyName,
        cr_number: crNumber,
      });
      // If email confirmation is enabled on the project,
      // Supabase returns no session — tell the user.
      if (!session) {
        setNeedConfirm(true);
        return;
      }
      // The localized router adds the /<locale> prefix itself —
      // passing an already-prefixed path yields /en/en/setup.
      router.replace('/setup');
    } catch (err) {
      const key = authErrorKey(err);
      const message = t(`errors.${key}`);
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="glass animate-[dialog-in_0.25s_ease-out] p-7 shadow-lift">
      <CardHeader className="items-center pb-2 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-b from-brand-500 to-brand-600 text-on-primary">
          <Building2 className="h-6 w-6" />
        </span>
        <CardTitle className="text-gradient text-2xl">{t('createAccount')}</CardTitle>
        <CardDescription>{t('createHint')}</CardDescription>
      </CardHeader>

      {needConfirm ? (
        <p className="mb-4 rounded-xl bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700">
          {t('errors.confirmEmail')}
        </p>
      ) : null}

      <form onSubmit={handleSignup} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="fullName">{t('fullName')}</Label>
          <div className="relative">
            <UserRound className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              id="fullName"
              autoComplete="name"
              required
              className="ps-10"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="companyName">{t('companyName')}</Label>
          <Input
            id="companyName"
            autoComplete="organization"
            required
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="crNumber">{t('crNumberOptional')}</Label>
          <Input
            id="crNumber"
            dir="ltr"
            value={crNumber}
            onChange={(e) => setCrNumber(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">{t('email')}</Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              dir="ltr"
              required
              className="ps-10"
              placeholder="you@company.sa"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">{t('password')}</Label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              dir="ltr"
              required
              minLength={6}
              className="ps-10"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        </div>

        {error ? (
          <p className="rounded-lg bg-neg-bg px-3 py-2 text-xs font-semibold text-neg-ink">
            {error}
          </p>
        ) : null}

        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? '…' : t('signupButton')}
        </Button>
      </form>

      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="text-muted">{t('haveAccount')}</span>
        <Link
          href="/login"
          className="font-bold text-brand-600 hover:text-brand-700"
        >
          {t('login')}
        </Link>
      </div>
    </Card>
  );
}
