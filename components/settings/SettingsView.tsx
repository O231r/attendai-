'use client';

/**
 * Settings: company profile + branches with the
 * map picker (FR-5.13 subset; full settings are
 * Phase 2).
 */
import { useState, type FormEvent } from 'react';
import { useRouter } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Building2, MapPin, Plus } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { MapPicker } from '@/components/setup/MapPicker';
import { AvatarEditor } from '@/components/profile/AvatarEditor';
import { addBranch } from '@/app/actions/setup';
import { useDemo } from '@/lib/demo/context';
import { demoAddBranch } from '@/lib/demo/store';
import type { Branch, Company } from '@/lib/supabase/types';

export function SettingsView({
  mode,
  company,
  branches,
}: {
  mode: 'demo' | 'live';
  company: Company;
  branches: Branch[];
}) {
  const t = useTranslations('settings');
  const tc = useTranslations('setup');
  const router = useRouter();
  const { refreshDemo } = useDemo();

  const [branchName, setBranchName] = useState('');
  const [lat, setLat] = useState(24.7136);
  const [lng, setLng] = useState(46.6753);
  const [radius, setRadius] = useState(150);
  const [busy, setBusy] = useState(false);

  async function handleAddBranch(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'demo') {
        demoAddBranch({
          name: branchName.trim(),
          lat,
          lng,
          radius_m: radius,
        });
        refreshDemo();
      } else {
        await addBranch({
          company_id: company.id,
          name: branchName.trim(),
          lat,
          lng,
          radius_m: radius,
        });
        router.refresh();
      }
      toast.success(t('branchAdded'));
      setBranchName('');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-slate-900">
        {t('title')}
      </h1>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-brand-500" />
            {t('companyProfile')}
          </CardTitle>
        </CardHeader>

        <div className="mb-5">
          <AvatarEditor
            mode={mode}
            kind="logo"
            src={company.logo_url ?? null}
            name={company.name}
            companyId={company.id}
          />
        </div>

        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold text-slate-400">
              {t('companyProfile')}
            </dt>
            <dd className="text-sm font-bold text-slate-800">
              {company.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-400">
              العربية
            </dt>
            <dd className="text-sm font-bold text-slate-800">
              {company.name_ar ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-400">
              CR
            </dt>
            <dd className="text-sm font-bold text-slate-800" dir="ltr">
              {company.cr_number ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-400">
              {t('phase2')}
            </dt>
            <dd className="text-sm font-bold text-slate-800">
              {company.timezone}
            </dd>
          </div>
        </dl>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-brand-500" />
            {t('branches')} ({branches.length})
          </CardTitle>
        </CardHeader>
        {branches.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {branches.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              >
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    {b.name}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-400" dir="ltr">
                    {b.lat.toFixed(4)}, {b.lng.toFixed(4)}
                  </p>
                </div>
                <Badge variant="info">
                  {b.radius_m} m
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-4 text-sm text-slate-400">
            —
          </p>
        )}

        <form
          onSubmit={handleAddBranch}
          className="mt-4 space-y-4 border-t border-slate-100 pt-5"
        >
          <p className="flex items-center gap-2 text-sm font-bold text-slate-700">
            <Plus className="h-4 w-4 text-brand-500" />
            {t('addBranch')}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="newBranchName">
              {tc('branchName')}
            </Label>
            <Input
              id="newBranchName"
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              placeholder="Head Office"
              required
            />
          </div>
          <MapPicker
            center={[lat, lng]}
            onPick={(a, b) => {
              setLat(a);
              setLng(b);
            }}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="newLat">{tc('latitude')}</Label>
              <Input
                id="newLat"
                type="number"
                step="any"
                dir="ltr"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newLng">{tc('longitude')}</Label>
              <Input
                id="newLng"
                type="number"
                step="any"
                dir="ltr"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newRadius">
                {tc('radius')}: {radius} m
              </Label>
              <input
                id="newRadius"
                type="range"
                min={50}
                max={1000}
                step={10}
                value={radius}
                onChange={(e) => setRadius(Number(e.target.value))}
                className="w-full accent-brand-600"
              />
            </div>
          </div>
          <Button type="submit" disabled={busy}>
            <Plus className="h-4 w-4" />
            {busy ? '…' : t('addBranch')}
          </Button>
        </form>
      </Card>

      <p className="text-xs text-slate-400">{t('phase2')}</p>
    </div>
  );
}
