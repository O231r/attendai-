'use client';

/**
 * The big Check-in / Check-out button (FR-2.1–2.7).
 *
 * Live Mode: browser geolocation → client-side distance
 * pre-check (FR-2.2) → server RPC which re-validates
 * everything server-side (FR-2.4: distance ≤ radius,
 * accuracy ≤ threshold, one check-in per day, server
 * timestamp). Accuracy = 0 is rejected (FR-2.5).
 *
 * Demo Mode: the same UI writes to the local demo
 * store only (Section 6).
 *
 * WebAuthn biometric confirmation arrives in Phase 2
 * (FR-2.3) — see the README caveat: a web app can only
 * verify that the device owner passed the phone's
 * biometric; it never sees raw fingerprint/face data.
 */
import {
  Crosshair,
  Fingerprint,
  LogOut,
  MapPin,
  Navigation,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { AnimatedCheck } from '@/components/shared/AnimatedCheck';
import { haversineMeters } from './haversine';
import { formatCountdown } from './useCountdown';
import { formatTime } from '@/lib/dates';
import { useHourCycle } from '@/lib/timeFormat';
import { useDemo } from '@/lib/demo/context';
import {
  demoCheckIn,
  demoCheckOut,
} from '@/lib/demo/store';
import { rpcErrorKey } from '@/lib/auth/routing';
import type { AttendanceLog, Branch } from '@/lib/supabase/types';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from '@/lib/navigation';
import { useLocale } from 'next-intl';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

type Status =
  | 'idle'
  | 'locating'
  | 'inside'
  | 'outside'
  | 'busy';

export function CheckInCard({
  mode,
  log,
  branch,
}: {
  mode: 'demo' | 'live';
  log: AttendanceLog | null;
  branch: Branch | null;
}) {
  const t = useTranslations('home');
  const tc = useTranslations('common');
  const te = useTranslations('errors');
  const router = useRouter();
  const locale = useLocale();
  const hourCycle = useHourCycle();
  const { refreshDemo } = useDemo();

  const [status, setStatus] = useState<Status>('idle');
  const [position, setPosition] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const checkedIn = Boolean(log?.check_in_at);
  const checkedOut = Boolean(log?.check_out_at);

  // Ticking clock for the work timer (FR-2.1)
  useEffect(() => {
    if (!checkedIn || checkedOut) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [checkedIn, checkedOut]);

  const elapsedMs = log?.check_in_at
    ? Math.max(0, now - new Date(log.check_in_at).getTime())
    : 0;

  const locate = useCallback(() => {
    setStatus('locating');
    setError(null);
    if (!navigator.geolocation) {
      setError(t('locationUnavailable'));
      setStatus('idle');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPosition({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
        if (!branch) {
          setStatus('idle');
          return;
        }
        const distance = haversineMeters(
          pos.coords.latitude,
          pos.coords.longitude,
          branch.lat,
          branch.lng
        );
        setStatus(distance <= branch.radius_m ? 'inside' : 'outside');
      },
      (err) => {
        setStatus('idle');
        setError(
          err.code === err.PERMISSION_DENIED
            ? t('locationDenied')
            : t('locationError')
        );
      },
      { enableHighAccuracy: true, maximumAge: 30_000 }
    );
  }, [branch, t]);

  // Auto-locate on mount (FR-2.2: button enabled only inside radius)
  useEffect(() => {
    if (mode === 'live' && !checkedIn && !position) {
      locate();
    }
  }, [mode, checkedIn, position, locate]);

  async function handleCheckIn() {
    setError(null);
    if (mode === 'demo') {
      try {
        if (!branch || !position) {
          // Demo without geolocation: simulate a check-in
          // at the branch.
          demoCheckIn({
            lat: branch?.lat ?? 24.7136,
            lng: branch?.lng ?? 46.6753,
            accuracy_m: 10,
            distance_m: 5,
            method: 'gps',
            branch_id: branch?.id ?? null,
          });
        } else {
          const distance = haversineMeters(
            position.lat,
            position.lng,
            branch.lat,
            branch.lng
          );
          if (distance > branch.radius_m) {
            setError(te('outside_geofence'));
            return;
          }
          demoCheckIn({
            lat: position.lat,
            lng: position.lng,
            accuracy_m: position.accuracy,
            distance_m: Math.round(distance),
            method: 'gps',
            branch_id: branch.id,
          });
        }
        refreshDemo();
        toast.success(t('checkedIn'));
      } catch (err) {
        toast.error(te(rpcErrorKey(err)));
      }
      return;
    }

    // Live mode
    if (!position) {
      locate();
      return;
    }
    if (!branch) {
      setError(t('noShift'));
      return;
    }
    // FR-2.5: accuracy = 0 is a spoofed reading
    if (position.accuracy === 0) {
      setError(te('gps_accuracy_invalid'));
      return;
    }
    setStatus('busy');
    try {
      const res = await fetch('/api/attendance/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lat: position.lat,
          lng: position.lng,
          accuracy_m: Math.round(position.accuracy),
          method: 'gps',
          branch_id: branch.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const message =
          json?.error ?? 'unexpected';
        throw new Error(message);
      }
      toast.success(t('checkedIn'));
      router.refresh();
    } catch (err) {
      const raw = (err as Error).message ?? 'unexpected';
      // Supabase RPC errors contain the exception key
      // (e.g. "outside_geofence") inside the message.
      const key = rpcErrorKey({ message: raw });
      const message =
        key === 'gps_accuracy_poor'
          ? te('gps_accuracy_poor', {
              accuracy: String(Math.round(position.accuracy)),
            })
          : te(key);
      setError(message);
      toast.error(message);
    } finally {
      setStatus('idle');
    }
  }

  async function handleCheckOut() {
    setError(null);
    if (mode === 'demo') {
      try {
        demoCheckOut();
        refreshDemo();
        toast.success(t('checkedOut'));
      } catch (err) {
        toast.error(te(rpcErrorKey(err)));
      }
      return;
    }
    if (!position) {
      locate();
      return;
    }
    setStatus('busy');
    try {
      const res = await fetch('/api/attendance/check-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lat: position.lat,
          lng: position.lng,
          accuracy_m: Math.round(position.accuracy),
          method: 'gps',
          branch_id: branch?.id ?? null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error ?? 'unexpected');
      }
      toast.success(t('checkedOut'));
      router.refresh();
    } catch (err) {
      const raw = (err as Error).message ?? 'unexpected';
      const key = rpcErrorKey({ message: raw });
      const message =
        key === 'gps_accuracy_poor'
          ? te('gps_accuracy_poor', {
              accuracy: String(Math.round(position.accuracy)),
            })
          : te(key);
      setError(message);
      toast.error(message);
    } finally {
      setStatus('idle');
    }
  }

  const distance =
    position && branch
      ? Math.round(
          haversineMeters(position.lat, position.lng, branch.lat, branch.lng)
        )
      : null;

  const inside = distance !== null && branch
    ? distance <= branch.radius_m
    : null;

  return (
    <Card className="relative overflow-hidden p-6">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -end-16 -top-16 h-48 w-48 rounded-full bg-brand-500/25 blur-3xl"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 -start-10 h-40 w-40 rounded-full bg-brand-700/15 blur-3xl"
      />
      <div className="relative">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-brand-500" />
            <span className="text-sm font-bold text-ink">
              {branch?.name ?? t('workArea')}
            </span>
          </div>
          {distance !== null && inside !== null ? (
            <Badge variant={inside ? 'success' : 'danger'}>
              {inside ? t('insideArea') : t('outsideArea')} ·{' '}
              {tc('meters', { value: distance })}
            </Badge>
          ) : (
            <Badge>{t('locating')}</Badge>
          )}
        </div>

        {checkedIn ? (
          <div className="mb-4 flex items-center gap-4 rounded-2xl bg-pos-bg p-4">
            <AnimatedCheck className="h-12 w-12 shrink-0 text-positive" />
            <div>
              <p className="text-13 font-bold text-pos-ink">
                {t('checkedInAt', {
                  time: formatTime(log?.check_in_at ?? null, locale, undefined, hourCycle),
                })}
              </p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-pos-ink">
                {formatCountdown(elapsedMs, locale)}
              </p>
              <p className="text-13 font-semibold text-pos-ink">
                {t('elapsed')}
              </p>
            </div>
          </div>
        ) : null}

        <div className="relative">
          {!checkedIn && !checkedOut && inside !== false ? (
            <span
              aria-hidden="true"
              className="absolute inset-0 animate-[ping-soft_1.8s_ease-out_infinite] rounded-xl border-2 border-brand-500"
            />
          ) : null}
          <Button
            size="lg"
            className="relative w-full !py-5 text-lg"
          disabled={
            status === 'busy' ||
            status === 'locating' ||
            (mode === 'live' && inside === false) ||
            checkedOut
          }
          onClick={checkedIn ? handleCheckOut : handleCheckIn}
        >
          {status === 'locating' ? (
            <>
              <Navigation className="h-5 w-5 animate-spin" />
              {t('locating')}
            </>
          ) : checkedIn ? (
            <>
              <LogOut className="h-5 w-5" />
              {t('checkOut')}
            </>
          ) : (
            <>
              <Crosshair className="h-5 w-5" />
              {t('checkIn')}
            </>
          )}
          </Button>
        </div>

        {inside === false ? (
          <p className="mt-3 flex items-center justify-center gap-2 text-center text-13 font-bold text-negative">
            <MapPin className="h-4 w-4" />
            {t('outsideArea')}
            {distance !== null ? ` · ${tc('meters', { value: distance })}` : ''}
          </p>
        ) : null}

        {error ? (
          <p className="mt-3 rounded-xl bg-neg-bg px-3 py-2 text-center text-13 font-semibold text-negative">
            {error}
          </p>
        ) : null}

        <p className="mt-4 flex items-start gap-2 text-13 leading-relaxed text-muted">
          <Fingerprint className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {t('biometricNote')}
        </p>
      </div>
    </Card>
  );
}
