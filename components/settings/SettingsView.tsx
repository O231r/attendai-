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
  LocateFixed,
  MapPin,
  Pencil,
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
import { TimeFormatToggle } from '@/components/shared/TimeFormatToggle';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { FormField } from '@/components/shared/FormField';
import { addBranch, updateBranch, updateCompany } from '@/app/actions/setup';
import { useDemo } from '@/lib/demo/context';
import {
  demoAddBranch,
  demoUpdateBranch,
  demoUpdateCompany,
  exportDemoState,
  getDemoSavedAt,
  getDemoStorageBytes,
  importDemoState,
  resetDemo,
} from '@/lib/demo/store';
import { downloadJson, safeFilename } from '@/lib/export/download';
import { getMyPosition } from '@/lib/geolocation';
import { formatDate, formatNumber, formatTime, todayInZone } from '@/lib/dates';
import { useHourCycle } from '@/lib/timeFormat';
import type { Branch, Company } from '@/lib/supabase/types';

function formatBytes(bytes: number, locale: string): string {
  if (bytes < 1024) return `${formatNumber(bytes, locale)} B`;
  if (bytes < 1024 * 1024)
    return `${formatNumber(Number((bytes / 1024).toFixed(1)), locale)} KB`;
  return `${formatNumber(Number((bytes / 1048576).toFixed(1)), locale)} MB`;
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
  const ts = useTranslations('setup');
  const tc = useTranslations('common');
  const te = useTranslations('errors');
  const locale = useLocale();
  const hourCycle = useHourCycle();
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
  // Non-null while the branch form is editing an existing branch
  // instead of adding a new one.
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [locating, setLocating] = useState(false);
  function thresholdValue(): string {
    const raw = (
      company.settings as Record<string, unknown> | null | undefined
    )?.gps_accuracy_threshold_m;
    return typeof raw === 'number' && Number.isFinite(raw)
      ? String(raw)
      : '50';
  }

  const [editingCompany, setEditingCompany] = useState(false);
  const [companyName, setCompanyName] = useState(company.name);
  const [companyNameAr, setCompanyNameAr] = useState(company.name_ar ?? '');
  const [crNumber, setCrNumber] = useState(company.cr_number ?? '');
  const [gpsThreshold, setGpsThreshold] = useState(() => thresholdValue());
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const lastSaved = demo ? getDemoSavedAt() : null;
  const bytes = demo ? getDemoStorageBytes() : 0;

  function openEditCompany() {
    setCompanyName(company.name);
    setCompanyNameAr(company.name_ar ?? '');
    setCrNumber(company.cr_number ?? '');
    setGpsThreshold(thresholdValue());
    setEditingCompany(true);
  }

  async function handleSaveCompany(e: FormEvent) {
    e.preventDefault();
    const threshold = Number(gpsThreshold);
    if (!Number.isInteger(threshold) || threshold < 10 || threshold > 2000) {
      setGpsError(te('invalid_gps_threshold'));
      return;
    }
    setGpsError(null);
    setBusy(true);
    try {
      const input = {
        name: companyName.trim(),
        name_ar: companyNameAr.trim() || null,
        cr_number: crNumber.trim() || null,
        gps_accuracy_threshold_m: threshold,
      };
      if (mode === 'demo') {
        demoUpdateCompany(input);
        refreshDemo();
      } else {
        await updateCompany({ id: company.id, ...input });
        router.refresh();
      }
      toast.success(t('companyUpdated'));
      setEditingCompany(false);
    } catch (err) {
      const code = (err as Error).message;
      toast.error(
        ['forbidden', 'unauthorized', 'invalid_name', 'invalid_gps_threshold'].includes(code)
          ? te(code as never)
          : code
      );
    } finally {
      setBusy(false);
    }
  }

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
    setConfirmReset(false);
    resetDemo();
    refreshDemo();
    toast.success(t('resetDone'));
    window.setTimeout(() => window.location.reload(), 600);
  }

  function openEditBranch(b: Branch) {
    setEditingBranch(b);
    setBranchName(b.name);
    setLat(b.lat);
    setLng(b.lng);
    setRadius(b.radius_m);
    setAddingBranch(true);
  }

  function closeBranchForm() {
    setAddingBranch(false);
    setEditingBranch(null);
    setBranchName('');
  }

  /**
   * Fills the form from this device's GPS position and moves
   * the map pin there. Only correct while the person filling
   * the form is physically at the branch — the map and the
   * manual lat/lng fields stay as the fallback.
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

  async function handleAddBranch(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (editingBranch) {
        if (mode === 'demo') {
          demoUpdateBranch(editingBranch.id, {
            name: branchName.trim(),
            lat,
            lng,
            radius_m: radius,
          });
          refreshDemo();
        } else {
          await updateBranch({
            id: editingBranch.id,
            company_id: company.id,
            name: branchName.trim(),
            lat,
            lng,
            radius_m: radius,
          });
          router.refresh();
        }
        toast.success(t('branchUpdated'));
      } else if (mode === 'demo') {
        demoAddBranch({
          name: branchName.trim(),
          lat,
          lng,
          radius_m: radius,
        });
        refreshDemo();
        toast.success(t('branchAdded'));
      } else {
        await addBranch({
          company_id: company.id,
          name: branchName.trim(),
          lat,
          lng,
          radius_m: radius,
        });
        router.refresh();
        toast.success(t('branchAdded'));
      }
      closeBranchForm();
    } catch (err) {
      const code = (err as Error).message;
      toast.error(
        /permission denied/i.test(code)
          ? t('permissionDenied')
          : code === 'branch_missing'
            ? t('branchMissing')
            : code
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-ink">
        {t('title')}
      </h1>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-muted" />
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

        {editingCompany ? (
          <form onSubmit={handleSaveCompany} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('companyName')} htmlFor="companyName">
                <Input
                  id="companyName"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  required
                />
              </FormField>
              <FormField label={t('companyNameAr')} htmlFor="companyNameAr">
                <Input
                  id="companyNameAr"
                  dir="rtl"
                  value={companyNameAr}
                  onChange={(e) => setCompanyNameAr(e.target.value)}
                />
              </FormField>
              <FormField label={t('crNumber')} htmlFor="crNumber">
                <Input
                  id="crNumber"
                  dir="ltr"
                  value={crNumber}
                  onChange={(e) => setCrNumber(e.target.value)}
                />
              </FormField>
              <FormField
                label={t('gpsAccuracy')}
                htmlFor="gpsThreshold"
                hint={t('gpsAccuracyHint')}
                error={gpsError ?? undefined}
              >
                <Input
                  id="gpsThreshold"
                  type="number"
                  dir="ltr"
                  min={10}
                  max={2000}
                  value={gpsThreshold}
                  onChange={(e) => {
                    setGpsThreshold(e.target.value);
                    setGpsError(null);
                  }}
                />
              </FormField>
              <div>
                <p className="mb-1.5 text-xs font-semibold text-muted">
                  {t('timezone')}
                </p>
                <p className="py-2 text-sm font-bold text-ink" dir="ltr">
                  {company.timezone}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" loading={busy}>
                {tc('save')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setEditingCompany(false)}
                disabled={busy}
              >
                {tc('cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold text-muted">
              {t('companyName')}
            </dt>
            <dd className="text-sm font-bold text-ink">
              {company.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-muted">
              {t('companyNameAr')}
            </dt>
            <dd className="text-sm font-bold text-ink">
              {company.name_ar ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-muted">
              {t('crNumber')}
            </dt>
            <dd className="text-sm font-bold text-ink" dir="ltr">
              {company.cr_number ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-muted">
              {t('timezone')}
            </dt>
            <dd className="text-sm font-bold text-ink" dir="ltr">
              {company.timezone}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-muted">
              {t('gpsAccuracy')}
            </dt>
            <dd className="text-sm font-bold text-ink" dir="ltr">
              {thresholdValue()} m
            </dd>
          </div>
        </dl>
            <div className="mt-4">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={openEditCompany}
              >
                <Pencil className="h-4 w-4" />
                {t('editCompany')}
              </Button>
            </div>
          </>
        )}
        <div className="mt-4 border-t border-rule pt-4">
          <TimeFormatToggle />
        </div>
        <div className="mt-4 border-t border-rule pt-4">
          <ThemeToggle />
        </div>
      </Card>

      <ConfirmDialog
        open={confirmReset}
        title={t('resetSample')}
        description={t('resetConfirm')}
        confirmLabel={t('resetSample')}
        destructive
        onConfirm={handleReset}
        onCancel={() => setConfirmReset(false)}
      />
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
              <Database className="h-4 w-4 text-muted" />
              {t('localData')}
            </CardTitle>
          </CardHeader>

          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl bg-pos-bg p-4">
              <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-positive" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-pos-ink">
                  {t('localSaved')}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-pos-ink">
                  {t('localDataHint')}
                </p>
                <p className="mt-2 text-xs font-semibold text-pos-ink">
                  {t('lastSaved')}:{' '}
                  {lastSaved
                    ? `${formatDate(lastSaved, locale)} · ${formatTime(
                        lastSaved,
                        locale, undefined, hourCycle
                      )}`
                    : t('neverSaved')}
                  {' · '}
                  {t('storageUsed')}: {formatBytes(bytes, locale)}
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
                loading={restoring}
              >
                <Upload className="h-4 w-4" />
                {t('restore')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setConfirmReset(true)}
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
            <p className="text-13 text-muted">{t('restoreHint')}</p>
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-muted" />
            {t('branchCount', { count: branches.length })}
          </CardTitle>
        </CardHeader>
        {branches.length > 0 ? (
          <ul className="divide-y divide-rule">
            {branches.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-raised"
              >
                <div>
                  <p className="text-sm font-bold text-ink">
                    {b.name}
                  </p>
                  <p className="text-xs font-semibold text-muted" dir="ltr">
                    {b.lat.toFixed(4)}, {b.lng.toFixed(4)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="info">
                    {tc('meters', { value: b.radius_m })}
                  </Badge>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => openEditBranch(b)}
                    aria-label={`${t('editBranch')}: ${b.name}`}
                  >
                    <Pencil className="h-4 w-4" />
                    {t('editBranch')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-4 text-sm text-muted">
            —
          </p>
        )}

        {!addingBranch ? (
          <div className="border-t border-line px-5 py-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setEditingBranch(null);
                setAddingBranch(true);
              }}
            >
              <Plus className="h-4 w-4" />
              {t('addBranch')}
            </Button>
          </div>
        ) : (
        <form
          onSubmit={handleAddBranch}
          className="mt-4 space-y-4 border-t border-line pt-5"
        >
          <p className="flex items-center gap-2 text-sm font-bold text-ink">
            {editingBranch ? (
              <Pencil className="h-4 w-4 text-muted" />
            ) : (
              <Plus className="h-4 w-4 text-muted" />
            )}
            {editingBranch ? t('editBranch') : t('addBranch')}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="newBranchName">
              {ts('branchName')}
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
          <div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleUseMyLocation()}
              loading={locating}
            >
              <LocateFixed className="h-4 w-4" />
              {ts('useMyLocation')}
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="newLat">{ts('latitude')}</Label>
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
              <Label htmlFor="newLng">{ts('longitude')}</Label>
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
                {ts('radius')}: {tc('meters', { value: radius })}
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
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={busy}>
              <Plus className="h-4 w-4" />
              {editingBranch ? t('editBranch') : t('addBranch')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={closeBranchForm}
              disabled={busy}
            >
              {tc('cancel')}
            </Button>
          </div>
        </form>
        )}
      </Card>

      <p className="text-13 text-muted">{t('phase2')}</p>
    </div>
  );
}
