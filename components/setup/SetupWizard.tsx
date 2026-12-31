'use client';

/**
 * First-owner setup wizard (FR-1.3):
 * 1. Company info → 2. First branch (map pin + radius) → 3. Invite employees.
 */
import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/lib/navigation';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  LocateFixed,
  MapPin,
  MailPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { MapPicker } from './MapPicker';
import { getMyPosition } from '@/lib/geolocation';
import { updateCompany, addBranch } from '@/app/actions/setup';
import type { Company } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';

const RIYADH: [number, number] = [24.7136, 46.6753];

export function SetupWizard({ company }: { company: Company }) {
  const t = useTranslations('setup');
  const tc = useTranslations('common');
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);

  // Step 1 — company
  const [name, setName] = useState(company.name);
  const [nameAr, setNameAr] = useState(company.name_ar ?? '');
  const [crNumber, setCrNumber] = useState(company.cr_number ?? '');

  // Step 2 — branch
  const [branchName, setBranchName] = useState('');
  const [lat, setLat] = useState(RIYADH[0]);
  const [lng, setLng] = useState(RIYADH[1]);
  const [radius, setRadius] = useState(150);
  const [locating, setLocating] = useState(false);

  // Step 3 — invites
  const [emails, setEmails] = useState('');
  const [invited, setInvited] = useState(false);

  async function saveCompany(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await updateCompany({
        id: company.id,
        name,
        name_ar: nameAr || null,
        cr_number: crNumber || null,
      });
      toast.success(t('saved'));
      setStep(1);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /**
   * Fills the pin from this device's GPS position. Correct
   * while the owner is standing at the first branch; the map
   * click and manual fields remain the fallback.
   */
  async function handleUseMyLocation() {
    setLocating(true);
    try {
      const pos = await getMyPosition();
      setLat(pos.lat);
      setLng(pos.lng);
    } catch (err) {
      const code = (err as Error).message;
      toast.error(
        code === 'location_denied'
          ? t('locationDenied')
          : code === 'location_unavailable'
            ? t('locationUnavailable')
            : t('locationError')
      );
    } finally {
      setLocating(false);
    }
  }

  async function saveBranch(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await addBranch({
        company_id: company.id,
        name: branchName,
        lat,
        lng,
        radius_m: radius,
      });
      toast.success(t('saved'));
      setStep(2);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendInvites(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const list = emails
        .split(/[,\n\s]+/)
        .map((x) => x.trim())
        .filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
      if (list.length === 0) {
        toast.error(t('inviteNone'));
        return;
      }
      const res = await fetch('/api/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emails: list }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        results: { email: string; ok: boolean; error?: string }[];
      };
      const failed = json.results.filter((r) => !r.ok);
      if (failed.length > 0) {
        toast.error(`${t('inviteFailed')} (${failed.map((f) => f.email).join(', ')})`);
      } else {
        toast.success(t('inviteSent'));
      }
      setInvited(true);
      setStep(2);
    } catch {
      toast.error(t('inviteFailed'));
    } finally {
      setBusy(false);
    }
  }

  const STEPS = [t('step1'), t('step2'), t('step3')];

  return (
    <Card className="p-7">
      <CardHeader className="items-center text-center">
        <CardTitle className="text-2xl">{t('title')}</CardTitle>
        <CardDescription>{t('subtitle')}</CardDescription>
      </CardHeader>

      {/* Step indicator */}
      <div className="mb-6 flex items-center justify-center gap-2">
        {STEPS.map((label, i) => (
          <div key={label} className="flex items-center gap-2">
            <span
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold',
                i < step
                  ? 'bg-positive text-white'
                  : i === step
                    ? 'bg-gradient-to-b from-brand-500 to-brand-600 text-on-primary'
                    : 'bg-raised text-muted'
              )}
            >
              {i < step ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
            </span>
            <span
              className={cn(
                'hidden text-xs font-semibold sm:block',
                i === step ? 'text-ink' : 'text-muted'
              )}
            >
              {label}
            </span>
            {i < STEPS.length - 1 ? (
              <span className="mx-1 h-px w-8 bg-line" />
            ) : null}
          </div>
        ))}
      </div>

      <p className="mb-4 text-center text-13 font-semibold text-muted">
        {t('stepOf', { current: step + 1, total: 3 })}
      </p>

      {step === 0 ? (
        <form onSubmit={saveCompany} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="companyName">{t('companyInfo')}</Label>
            <Input
              id="companyName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nameAr">
              {t('companyInfo')} (العربية)
            </Label>
            <Input
              id="nameAr"
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cr">{t('crNumberOptional')}</Label>
            <Input
              id="cr"
              dir="ltr"
              value={crNumber}
              onChange={(e) => setCrNumber(e.target.value)}
            />
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? t('saving') : `${t('next')} `}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      ) : null}

      {step === 1 ? (
        <form onSubmit={saveBranch} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="branchName">{t('branchName')}</Label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input
                id="branchName"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder="Head Office"
                required
                className="ps-10"
              />
            </div>
          </div>

          <MapPicker
            center={[lat, lng]}
            onPick={(a, b) => {
              setLat(a);
              setLng(b);
            }}
          />
          <div className="flex justify-center">
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleUseMyLocation()}
              disabled={locating}
            >
              <LocateFixed className="h-4 w-4" />
              {locating ? t('locating') : t('useMyLocation')}
            </Button>
          </div>
          <p className="text-center text-13 text-muted">
            {t('mapHint')}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lat">{t('latitude')}</Label>
              <Input
                id="lat"
                dir="ltr"
                type="number"
                step="any"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lng">{t('longitude')}</Label>
              <Input
                id="lng"
                dir="ltr"
                type="number"
                step="any"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="radius">
              {t('radius')}: {tc('meters', { value: radius })}
            </Label>
            <input
              id="radius"
              type="range"
              min={50}
              max={1000}
              step={10}
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              className="w-full accent-brand-600"
            />
          </div>

          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStep(0)}
            >
              <ArrowLeft className="h-4 w-4" />
              {t('back')}
            </Button>
            <Button type="submit" size="lg" className="flex-1" disabled={busy}>
              {busy ? t('saving') : `${t('next')} `}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </form>
      ) : null}

      {step === 2 ? (
        <form onSubmit={sendInvites} className="space-y-4">
          <p className="text-sm text-muted">{t('inviteHint')}</p>
          <div className="space-y-1.5">
            <Label htmlFor="emails">{t('inviteEmails')}</Label>
            <div className="relative">
              <MailPlus className="pointer-events-none absolute start-3.5 top-3 h-4 w-4 text-muted" />
              <textarea
                id="emails"
                dir="ltr"
                rows={4}
                className="field resize-none ps-10"
                placeholder="sarah@company.sa, khalid@company.sa"
                value={emails}
                onChange={(e) => setEmails(e.target.value)}
              />
            </div>
          </div>

          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStep(1)}
            >
              <ArrowLeft className="h-4 w-4" />
              {t('back')}
            </Button>
            <Button type="submit" size="lg" className="flex-1" disabled={busy}>
              {busy ? t('saving') : t('inviteButton')}
            </Button>
          </div>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => router.push('/dashboard')}
          >
            {t('skip')}
          </Button>
        </form>
      ) : null}

      {invited ? (
        <p className="mt-4 flex items-center justify-center gap-2 text-center text-xs font-semibold text-positive">
          <Building2 className="h-4 w-4" />
          {t('inviteSent')}
        </p>
      ) : null}
    </Card>
  );
}
