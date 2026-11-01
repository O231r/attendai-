'use client';

/**
 * Login page (FR-1.1, FR-1.2, Section 6 Demo Mode).
 *
 * - Live Mode: Supabase email/password, then role is read
 *   from the `employees` table before routing (bug #6).
 * - Demo Mode buttons run entirely on local seed data with
 *   zero Supabase calls.
 * - When Supabase is unreachable/paused, a friendly notice
 *   offers Demo Mode instead of "Failed to fetch" (bug #11).
 */
import { useEffect, useState, type FormEvent } from 'react';
import { useLocale } from 'next-intl';
import { Link, useRouter } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  CloudOff,
  HardDrive,
  KeyRound,
  Mail,
  UserRound,
  UsersRound,
  Vault,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSession } from '@/lib/auth/session-context';
import { useDemo } from '@/lib/demo/context';
import {
  createClient,
  isSupabaseConfigured,
} from '@/lib/supabase/client';
import { resolveRouteForRole } from '@/lib/auth/routing';
import type { AppRole } from '@/lib/auth/routing';

function authErrorKey(error: unknown): string {
  const code = (error as { code?: string })?.code;
  const message = (error as { message?: string })?.message ?? '';
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) {
    return 'invalidCredentials';
  }
  if (code === 'email_exists' || /user already registered/i.test(message)) {
    return 'emailInUse';
  }
  if (
    (error as Error)?.name?.includes('Fetch') ||
    /fetch failed|network error/i.test(message)
  ) {
    return 'network';
  }
  return 'unknown';
}

export default function LoginPage() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const router = useRouter();
  const { signIn } = useSession();
  const { enterDemo } = useDemo();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [liveUnavailable, setLiveUnavailable] = useState(false);
  const configured = isSupabaseConfigured();

  // Reachability probe — runs once per mount.
  useEffect(() => {
    if (!configured) {
      setLiveUnavailable(true);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        await supabase.auth.getUser();
      } catch (e) {
        const name = (e as Error)?.name ?? '';
        const message = (e as Error)?.message ?? '';
        if (
          !cancelled &&
          (name.includes('Fetch') || /fetch failed/i.test(message))
        ) {
          setLiveUnavailable(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [configured]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
      // FR-1.2: resolve the role from the DB, then route.
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('no_user');
      const { data: profile } = await supabase
        .from('employees')
        .select('role')
        .eq('id', auth.user.id)
        .single();
      const role = (profile?.role ?? null) as AppRole | null;
      router.replace(resolveRouteForRole(role));
    } catch (err) {
      const key = authErrorKey(err);
      const message = t(`errors.${key}`);
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  function startDemo(role: 'employee' | 'manager') {
    try {
      enterDemo(role);
    } catch {
      toast.error(t('localFailed'));
      return;
    }
    // Full reload so Server Components re-render from the
    // local data layer (the `attendai_demo` cookie).
    window.location.href = `/${locale}/${role === 'employee' ? 'home' : 'dashboard'}`;
  }

  return (
    <Card className="p-7">
      <CardHeader className="items-center pb-2 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-600 to-cyan-500 text-white shadow-lg shadow-brand-500/30">
          <Vault className="h-6 w-6" />
        </span>
        <CardTitle className="text-2xl">
          {configured ? t('welcome') : t('localTitle')}
        </CardTitle>
        <CardDescription>
          {configured ? t('welcomeHint') : t('localHint')}
        </CardDescription>
      </CardHeader>

      {configured ? (
        <>
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">{t('email')}</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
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
                <KeyRound className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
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
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">
                {error}
              </p>
            ) : null}

            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? '…' : t('loginButton')}
            </Button>
          </form>

          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-slate-500">{t('noAccount')}</span>
            <Link
              href="/signup"
              className="font-bold text-brand-600 hover:text-brand-700"
            >
              {t('signup')}
            </Link>
          </div>
          <div className="mt-1 flex items-center justify-between text-sm">
            <span className="text-slate-500">{t('haveAccount')}</span>
            <Link
              href="/reset"
              className="font-bold text-brand-600 hover:text-brand-700"
            >
              {t('reset')}
            </Link>
          </div>

          <div className="my-6 flex items-center gap-3">
            <span className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-bold text-slate-500">
              {t('demoSection')}
            </span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          {liveUnavailable ? (
            <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3">
              <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="text-xs font-bold text-amber-800">
                  {t('liveUnavailable')}
                </p>
                <p className="mt-0.5 text-[11px] text-amber-700">
                  {t('liveUnavailableHint')}
                </p>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div>
            <p className="text-xs font-bold text-emerald-900">
              {t('localSaved')}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-emerald-800">
              {t('localSavedHint')}
            </p>
          </div>
        </div>
      )}

      {configured ? (
        <p className="mb-3 text-center text-[11px] text-slate-500">
          {t('demoDescription')}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Button
          variant={configured ? 'outline' : 'secondary'}
          size="lg"
          onClick={() => startDemo('employee')}
          className="w-full"
        >
          <UserRound className="h-4 w-4" />
          {t('demoEmployee')}
        </Button>
        <Button
          variant={configured ? 'outline' : 'primary'}
          size="lg"
          onClick={() => startDemo('manager')}
          className="w-full"
        >
          <UsersRound className="h-4 w-4" />
          {t('demoManager')}
        </Button>
      </div>
      {!configured ? (
        <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-500">
          {t('demoDescription')}
        </p>
      ) : null}
    </Card>
  );
}
