'use client';

/**
 * Password reset request (FR-1.1).
 */
import { useState, type FormEvent } from 'react';
import { Link } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Building2, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSession } from '@/lib/auth/session-context';

export default function ResetPage() {
  const t = useTranslations('auth');
  const { resetPassword } = useSession();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await resetPassword(email);
      setSent(true);
      toast.success(t('resetSent', { email }));
    } catch (err) {
      const message =
        (err as Error)?.name?.includes('Fetch') ||
        /fetch failed/i.test((err as Error)?.message ?? '')
          ? t('errors.network')
          : t('errors.unknown');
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
        <CardTitle className="text-gradient text-2xl">{t('reset')}</CardTitle>
        <CardDescription>
          {t('resetHint')}
        </CardDescription>
      </CardHeader>

      {sent ? (
        <p className="rounded-lg bg-raised px-3 py-2 text-center text-xs font-semibold text-ink">
          {t('resetSent', { email })}
        </p>
      ) : (
        <form onSubmit={handleReset} className="space-y-4">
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

          {error ? (
            <p className="rounded-lg bg-neg-bg px-3 py-2 text-xs font-semibold text-neg-ink">
              {error}
            </p>
          ) : null}

          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? '…' : t('resetButton')}
          </Button>
        </form>
      )}

      <div className="mt-4 flex items-center justify-between text-sm">
        <Link
          href="/login"
          className="font-bold text-brand-600 hover:text-brand-700"
        >
          {t('login')}
        </Link>
        <Link
          href="/signup"
          className="font-bold text-brand-600 hover:text-brand-700"
        >
          {t('signup')}
        </Link>
      </div>
    </Card>
  );
}
