'use client';

/**
 * Employee profile (FR-7.2).
 */
import { useState } from 'react';
import { useRouter } from '@/lib/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  CalendarDays,
  Camera,
  FileText,
  Landmark,
  MessageCircle,
  Printer,
  UserRound,
  Wallet,
} from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/shared/EmptyState';
import { AvatarEditor } from '@/components/profile/AvatarEditor';
import { PayslipDialog } from '@/components/payroll/PayslipDialog';
import { useDemo } from '@/lib/demo/context';
import { demoSetWhatsappOptOut } from '@/lib/demo/store';
import { setWhatsappOptOut } from '@/app/actions/notifications';
import { rowFromPayslip } from '@/lib/payroll/rows';
import {
  formatCurrency,
  formatDate,
} from '@/lib/dates';
import type { Contract, Employee, Payslip } from '@/lib/supabase/types';

export function ProfileView({
  mode,
  profile,
  contracts,
  payslips,
  locale,
  companyName = '',
  companyNameAr = null,
}: {
  mode: 'demo' | 'live';
  profile: Employee;
  contracts: Contract[];
  payslips: Payslip[];
  locale: string;
  companyName?: string;
  companyNameAr?: string | null;
}) {
  const t = useTranslations('profile');
  const tc = useTranslations('contracts');
  const tf = useTranslations('finance');
  const tp = useTranslations('payroll');
  const router = useRouter();
  const { refreshDemo } = useDemo();
  const [openPayslip, setOpenPayslip] = useState<Payslip | null>(null);
  const [optOut, setOptOut] = useState(profile.whatsapp_opt_out ?? false);
  const [savingOptOut, setSavingOptOut] = useState(false);

  async function changeWhatsApp(next: boolean) {
    setOptOut(next);
    setSavingOptOut(true);
    try {
      if (mode === 'demo') {
        demoSetWhatsappOptOut(next);
        refreshDemo();
      } else {
        await setWhatsappOptOut(next);
        router.refresh();
      }
      toast.success(t('whatsappSaved'));
    } catch {
      setOptOut(!next);
      toast.error(t('whatsappFailed'));
    } finally {
      setSavingOptOut(false);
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
            <Camera className="h-4 w-4 text-brand-500" />
            {t('photo')}
          </CardTitle>
        </CardHeader>
        <AvatarEditor
          mode={mode}
          kind="avatar"
          src={profile.avatar_url ?? null}
          name={profile.full_name ?? profile.email ?? ''}
        />
      </Card>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserRound className="h-4 w-4 text-brand-500" />
              {t('personalInfo')}
            </CardTitle>
          </CardHeader>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold text-slate-500">
                {t('personalInfo')}
              </dt>
              <dd className="text-sm font-bold text-slate-800">
                {profile.full_name ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-500">
                {t('email')}
              </dt>
              <dd
                className="truncate text-sm font-bold text-slate-800"
                dir="ltr"
              >
                {profile.email ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-500">
                {t('phone')}
              </dt>
              <dd className="text-sm font-bold text-slate-800" dir="ltr">
                {profile.phone ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-500">
                {t('department') ?? 'Department'}
              </dt>
              <dd className="text-sm font-bold text-slate-800">
                {profile.department ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-500">
                {t('position') ?? 'Position'}
              </dt>
              <dd className="text-sm font-bold text-slate-800">
                {profile.position ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-500">
                {t('leaveBalance')}
              </dt>
              <dd className="text-sm font-bold text-slate-800">
                {profile.leave_balance ?? '—'} {t('daysLeft')}
              </dd>
            </div>
          </dl>
        </Card>

        <div className="space-y-5">
          <Card className="flex items-center gap-4 p-5">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-cyan-400 text-white shadow-lg shadow-brand-500/30">
              <Wallet className="h-6 w-6" />
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-500">
                {t('leaveBalance')}
              </p>
              <p className="text-2xl font-extrabold text-slate-900">
                {profile.leave_balance ?? '—'}
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <MessageCircle className="h-4 w-4 text-brand-500" />
                  {t('whatsapp')}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {t('whatsappHint')}
                </p>
              </div>
              <input
                type="checkbox"
                checked={!optOut}
                disabled={savingOptOut}
                onChange={(event) => void changeWhatsApp(!event.target.checked)}
                className="mt-1 h-5 w-5 accent-brand-600"
                aria-label={t('whatsapp')}
              />
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              {optOut ? t('whatsappOff') : t('whatsappOn')}
            </p>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-brand-500" />
            {t('contract')}
          </CardTitle>
        </CardHeader>
        {contracts.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-slate-500">
            {t('noContract')}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {contracts.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              >
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-slate-500" />
                  <span className="text-sm font-bold text-slate-800">
                    {tc(c.type)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">
                    {c.end_date
                      ? tc('expiresOn', {
                          date: formatDate(c.end_date, locale),
                        })
                      : tc('indefinite')}
                  </span>
                  <Badge
                    variant={
                      c.status === 'active' ? 'success' : 'warning'
                    }
                  >
                    {c.status}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Landmark className="h-4 w-4 text-brand-500" />
            {t('payslips')}
          </CardTitle>
        </CardHeader>
        {payslips.length === 0 ? (
          <EmptyState icon={Landmark} title={t('noPayslips')} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {payslips.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              >
                <span className="text-sm font-bold text-slate-800">
                  {formatDate(p.period_month, locale)}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-brand-600">
                    {formatCurrency(p.net ?? 0, locale)}
                  </span>
                  <Badge variant={p.status === 'paid' ? 'success' : 'default'}>
                    {tp(`statuses.${p.status ?? 'draft'}`)}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setOpenPayslip(p)}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    {t('payslipPdf')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="text-[11px] text-slate-500">
        {tf('sar')} · {t('salary')}:{' '}
        {formatCurrency(profile.base_salary ?? 0, locale)}
      </p>

      <PayslipDialog
        open={openPayslip !== null}
        onClose={() => setOpenPayslip(null)}
        row={
          openPayslip
            ? rowFromPayslip(openPayslip, profile.full_name ?? '—')
            : null
        }
        locale={locale}
        companyName={companyName}
        companyNameAr={companyNameAr}
        employee={profile}
      />
    </div>
  );
}
