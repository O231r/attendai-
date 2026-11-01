'use client';

/**
 * Settings: company profile + branches with the
 * map picker (FR-5.13 subset; full settings are
 * Phase 2).
 */
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useRouter } from '@/lib/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  Building2,
  Database,
  Download,
  HardDrive,
  MapPin,
  Plus,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { MapPicker } from '@/components/setup/MapPicker';
import { AvatarEditor } from '@/components/profile/AvatarEditor';
import { NotificationSettingsCard } from '@/components/settings/NotificationSettingsCard';
import { LaborLawCard } from '@/components/settings/LaborLawCard';
import { addBranch } from '@/app/actions/setup';
import { useDemo } from '@/lib/demo/context';
import {
  demoAddBranch,
  exportDemoState,
  getDemoSavedAt,
  getDemoStorageBytes,
  importDemoState,
  resetDemo,
} from '@/lib/demo/store';
import { downloadJson, safeFilename } from '@/lib/export/download';
import { formatDate, formatTime, todayInZone } from '@/lib/dates';
import type { Branch, Company } from '@/lib/supabase/types';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SettingsView({
  mode,
  company,
  branches,
  whatsappConfigured = false,
}: {
  mode: 'demo' | 'live';
  company: Company;
  branches: Branch[];
  whatsappConfigured?: boolean;
}) {
  const t = useTranslations('settings');
  const tc = useTranslations('setup');
  const locale = useLocale();
  const router = useRouter();
  const { demo, refreshDemo } = useDemo();
  const fileRef = useRef<HTMLInputElement>(null);

  const [branchName, setBranchName] = useState('');
  // The map (Leaflet, ~45 kB) only downloads when the branch
  // form is opened, keeping it off the settings first-load.
  const [addingBranch, setAddingBranch] = useState(false);
  const [lat, setLat] = useState(24.7136);
  const [lng, setLng] = useState(46.6753);
  const [radius, setRadius] = useState(150);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const lastSaved = demo ? getDemoSavedAt() : null;
  const bytes = demo ? getDemoStorageBytes() : 0;

  function handleBackup() {
    try {
      downloadJson(
        `${safeFilename(['attendai-backup', todayInZone()])}.json`,
        exportDemoState()
      );
      toast.success(t('backupSaved'));
    } catch {
      toast.error(t('backupFailed'));
    }
  }

  async function handleRestore(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRestoring(true);
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('too_large');
      importDemoState(await file.text());
      refreshDemo();
      toast.success(t('restoreDone'));
      // The restored role drives the server layout, so a full reload
      // is required. The short pause lets the toast be seen.
      window.setTimeout(() => window.location.reload(), 900);
    } catch (err) {
      const code = (err as Error).message;
      toast.error(
        code === 'backup_version' ? t('backupVersion') : t('backupInvalid')
      );
    } finally {
      setRestoring(false);
    }
  }

  function handleReset() {
    if (!window.confirm(t('resetConfirm'))) return;
    resetDemo();
    refreshDemo();
    toast.success(t('resetDone'));
    window.setTimeout(() => window.location.reload(), 600);
  }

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
      setAddingBranch(false);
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
            <dt className="text-xs font-semibold text-slate-500">
              {t('companyProfile')}
            </dt>
            <dd className="text-sm font-bold text-slate-800">
              {company.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500">
              العربية
            </dt>
            <dd className="text-sm font-bold text-slate-800">
              {company.name_ar ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500">
              CR
            </dt>
            <dd className="text-sm font-bold text-slate-800" dir="ltr">
              {company.cr_number ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500">
              {t('phase2')}
            </dt>
            <dd className="text-sm font-bold text-slate-800">
              {company.timezone}
            </dd>
          </div>
        </dl>
      </Card>

      <NotificationSettingsCard
        mode={mode}
        company={company}
        whatsappConfigured={whatsappConfigured}
      />

      <LaborLawCard />

      {mode === 'demo' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-brand-500" />
              {t('localData')}
            </CardTitle>
          </CardHeader>

          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-emerald-900">
                  {t('localSaved')}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-emerald-800">
                  {t('localDataHint')}
                </p>
                <p className="mt-2 text-[11px] font-semibold text-emerald-700">
                  {t('lastSaved')}:{' '}
                  {lastSaved
                    ? `${formatDate(lastSaved, locale)} · ${formatTime(
                        lastSaved,
                        locale
                      )}`
                    : t('neverSaved')}
                  {' · '}
                  {t('storageUsed')}: {formatBytes(bytes)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="secondary" onClick={handleBackup}>
                <Download className="h-4 w-4" />
                {t('backup')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => fileRef.current?.click()}
                disabled={restoring}
              >
                <Upload className="h-4 w-4" />
                {restoring ? '…' : t('restore')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={handleReset}
              >
                <RotateCcw className="h-4 w-4" />
                {t('resetSample')}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                aria-label={t('restore')}
                className="sr-only"
                onChange={handleRestore}
              />
            </div>
            <p className="text-xs text-slate-500">{t('restoreHint')}</p>
          </div>
        </Card>
      ) : null}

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
                  <p className="text-[11px] font-semibold text-slate-500" dir="ltr">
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
          <p className="px-5 pb-4 text-sm text-slate-500">
            —
          </p>
        )}

        {!addingBranch ? (
          <div className="border-t border-slate-100 px-5 py-4">
            <Button type="button" variant="secondary" onClick={() => setAddingBranch(true)}>
              <Plus className="h-4 w-4 text-brand-500" />
              {t('addBranch')}
            </Button>
          </div>
        ) : (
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
        )}
      </Card>

      <p className="text-xs text-slate-500">{t('phase2')}</p>
    </div>
  );
}
