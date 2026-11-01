'use client';

/**
 * Biometric confirmation gate (FR-2.3).
 *
 * Sits between "tap Check in" and the check-in being recorded, and
 * offers the two paths the spec allows:
 *
 *   1. WebAuthn user verification — the phone confirms its owner
 *      is present and signs a server challenge.
 *   2. The branch QR code, for when biometrics or GPS are not
 *      available (old hardware, a shared tablet, a laptop).
 *
 * In Demo Mode path 1 is simulated with a clearly-labelled button
 * so the flow can be reviewed without a phone in hand. It is not
 * pretending to be real: the label says exactly what it does.
 */
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Fingerprint,
  Loader2,
  QrCode,
  ShieldCheck,
  ShieldX,
} from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar } from '@/components/shared/Avatar';
import {
  detectBiometricSupport,
  verifyBiometric,
  type BiometricReason,
} from '@/lib/biometrics/webauthn';
import { verifyToken } from '@/lib/qr/token';
import type { Employee } from '@/lib/supabase/types';

export type GateMethod = 'biometric' | 'qr';

/** Prefixed so the translation namespace stays flat. null = no error. */
type GateReason =
  | BiometricReason
  | 'qr_malformed'
  | 'qr_wrong'
  | 'qr_expired'
  | null;

export function BiometricGate({
  open,
  onClose,
  mode,
  employee,
  /** null = this device has no enrolled credential yet. */
  credentialIds,
  /** Present only when the employee has enrolled a device. */
  challenge,
  branchSecret,
  onVerified,
}: {
  open: boolean;
  onClose: () => void;
  mode: 'demo' | 'live';
  employee: Pick<Employee, 'full_name' | 'avatar_url' | 'id'>;
  credentialIds: string[];
  /** Server-issued challenge, live mode only. */
  challenge: string | null;
  /** QR fallback: the secret of the branch the employee is assigned
   *  to. The server resolves the branch from the employee's own
   *  shift assignment, so the client never picks which branch a
   *  code is checked against. */
  branchSecret: string | null;
  onVerified: (method: GateMethod) => void;
}) {
  const t = useTranslations('biometrics');
  const [tab, setTab] = useState<GateMethod>('biometric');
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<GateReason>(null);
  const [code, setCode] = useState('');

  const support = detectBiometricSupport();
  const enrolled = credentialIds.length > 0;

  useEffect(() => {
    if (!open) return;
    setReason(null);
    setCode('');
    // No credential means the biometric tab cannot succeed, so open
    // on QR rather than showing a button that always fails.
    setTab(enrolled && support === 'ready' ? 'biometric' : 'qr');
  }, [open, enrolled, support]);

  async function runBiometric() {
    setBusy(true);
    setReason(null);
    try {
      if (mode === 'demo') {
        // No real authenticator exists in a browser preview; the
        // button is labelled "simulate" so this cannot be mistaken
        // for a passing check.
        await new Promise((r) => setTimeout(r, 700));
        onVerified('biometric');
        return;
      }
      if (!challenge) {
        setReason('challenge_expired');
        return;
      }
      const result = await verifyBiometric(challenge, credentialIds);
      if (!result.ok) {
        setReason(result.reason ?? 'invalid-assertion');
        return;
      }
      onVerified('biometric');
    } finally {
      setBusy(false);
    }
  }

  function submitCode() {
    if (!branchSecret) return;
    const result = verifyToken(branchSecret, code);
    if (result.ok) {
      onVerified('qr');
      return;
    }
    setReason(`qr_${result.reason}` as GateReason);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('title')}
      description={t('subtitle')}
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3">
          <Avatar
            src={employee.avatar_url ?? null}
            name={employee.full_name ?? ''}
            id={employee.id}
            size="sm"
          />
          <p className="text-sm font-bold text-slate-700">
            {employee.full_name}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <TabButton
            active={tab === 'biometric'}
            onClick={() => {
              setTab('biometric');
              setReason(null);
            }}
            icon={Fingerprint}
            label={t('tabBiometric')}
          />
          <TabButton
            active={tab === 'qr'}
            onClick={() => {
              setTab('qr');
              setReason(null);
            }}
            icon={QrCode}
            label={t('tabQr')}
          />
        </div>

        {tab === 'biometric' ? (
          <div className="space-y-3 text-center">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-brand-50">
              <Fingerprint className="h-10 w-10 text-brand-500" />
            </div>
            <p className="text-sm text-slate-600">{t('prompt')}</p>

            {!enrolled ? (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">
                {t('notEnrolled')}
              </p>
            ) : support !== 'ready' ? (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">
                {support === 'insecure-context'
                  ? t('insecureContext')
                  : t('unsupported')}
              </p>
            ) : null}

            <Button
              onClick={() => void runBiometric()}
              disabled={busy || !enrolled || support !== 'ready'}
              className="w-full"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Fingerprint className="h-4 w-4" />
              )}
              {mode === 'demo' ? t('simulateDemo') : t('confirm')}
            </Button>

            <p className="text-[11px] leading-relaxed text-slate-500">
              {t('caveat')}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">{t('qrPrompt')}</p>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="000000"
              dir="ltr"
              className="text-center text-2xl font-extrabold tracking-[0.4em]"
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitCode();
              }}
            />
            <Button
              onClick={submitCode}
              disabled={busy || code.replace(/\D/g, '').length < 6}
              className="w-full"
            >
              <QrCode className="h-4 w-4" />
              {t('verifyCode')}
            </Button>
          </div>
        )}

        {reason ? (
          <p className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            <ShieldX className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t(`errors.${reason}` as never)}
          </p>
        ) : (
          <p className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-500">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t('noRawData')}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Fingerprint;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition ${
        active
          ? 'bg-brand-600 text-white'
          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
      }`}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}