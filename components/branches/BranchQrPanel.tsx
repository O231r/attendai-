'use client';

/**
 * Rotating QR code for a branch (FR-2.3 fallback).
 *
 * Shown on the manager's device at the branch; employees scan it
 * from the app when biometrics are unavailable. The code rotates
 * every 30 seconds (see lib/qr/token.ts) so a screenshot is
 * useless a minute later — that rotation IS the anti-fraud
 * property, which is why the countdown is shown prominently rather
 * than hidden.
 *
 * The branch `qr_secret` is passed in already rendered: the token
 * is derived on the server and only the short code reaches here.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { ShieldCheck, TimerReset } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { currentToken } from '@/lib/qr/token';

export function BranchQrPanel({
  branchId,
  branchName,
  qrSecret,
}: {
  branchId: string;
  branchName: string;
  qrSecret: string;
}) {
  const t = useTranslations('qr');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [token, setToken] = useState(() => currentToken(qrSecret));
  const [secondsLeft, setSecondsLeft] = useState(token.expiresInSeconds);

  // Re-derive on the rotation boundary rather than on a timer that
  // can drift: tick every 250ms, and only when the window actually
  // changes does a new token get painted.
  useEffect(() => {
    const tick = () => {
      const next = currentToken(qrSecret);
      setSecondsLeft(next.expiresInSeconds);
      setToken((prev) => (prev.token === next.token ? prev : next));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [qrSecret]);

  const payload = useMemo(
    () => `ATTENDAI:${branchId}:${token.token}`,
    [branchId, token.token]
  );

  useEffect(() => {
    if (!canvasRef.current) return;
    void QRCode.toCanvas(canvasRef.current, payload, {
      width: 208,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172aff', light: '#ffffffff' },
    });
  }, [payload]);

  // Last few seconds: the bar is the warning that the code is
  // about to change under the person scanning it.
  const ratio = Math.max(0, Math.min(1, secondsLeft / 30));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-brand-500" />
          {t('title')}
        </CardTitle>
      </CardHeader>

      <div className="flex flex-col items-center gap-3">
        <canvas
          ref={canvasRef}
          className="rounded-2xl border border-slate-200 bg-white"
          aria-label={t('scanLabel')}
        />

        <p className="text-3xl font-extrabold tabular-nums tracking-[0.3em] text-slate-900">
          {token.token}
        </p>

        <div className="w-full max-w-56">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                secondsLeft <= 5 ? 'bg-rose-500' : 'bg-brand-500'
              }`}
              style={{ width: `${ratio * 100}%` }}
            />
          </div>
          <p className="mt-1.5 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-500">
            <TimerReset className="h-3 w-3" />
            {t('rotatesIn', { seconds: secondsLeft })}
          </p>
        </div>

        <p className="text-center text-[11px] leading-relaxed text-slate-500">
          {t('branchLabel')}: {branchName}
          <br />
          {t('hint')}
        </p>
      </div>
    </Card>
  );
}