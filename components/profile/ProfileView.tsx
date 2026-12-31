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
import { TimeFormatToggle } from '@/components/shared/TimeFormatToggle';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { useDemo } from '@/lib/demo/context';
import { demoSetWhatsappOptOut } from '@/lib/demo/store';
import { setWhatsappOptOut } from '@/app/actions/notifications';
import { rowFromPayslip } from '@/lib/payroll/rows';
import {
  formatCurrency,
  formatDate,
  formatNumber,
} from '@/lib/dates';
import type { Contract, Employee, Payslip } from '@/lib/supabase/types';

const CONTRACT_STATUS: Record<
  Contract['status'],
  'success' | 'warning' | 'danger' | 'default'
> = {
  active: 'success',
  expiring: 'warning',
  expired: 'danger',
  terminated: 'default',
};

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
  const tp = useTranslations('payroll');
  const ts = useTranslations('employees');
  const router = useRouter();
  const { refreshDemo } = useDemo();
  const [openPayslip, setOpenPayslip] = useState<Payslip | null>(null);
  const [optOut, setOptOut] = useState(profile.whatsapp_opt_out ?? false);
  const [savingOptOut, setSavingOptOut] = useState(false);
  const salaryRows = [
    { label: ts('baseSalary'), value: profile.base_salary ?? 0 },
    { label: ts('housingAllowance'), value: profile.housing_allowance ?? 0 },
    { label: ts('transportAllowance'), value: profile.transport_allowance ?? 0 },
    { label: ts('otherAllowance'), value: profile.other_allowance ?? 0 },
  ];
  const salaryTotal = salaryRows.reduce((sum, r) => sum + r.value, 0);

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
      <h1 className="text-2xl font-bold text-ink">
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

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserRound className="h-4 w-4 text-brand-500" />
              {t('personalInfo')}
            </CardTitle>
          </CardHeader>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold text-muted">{t('name')}</dt>
              <dd className="text-sm font-bold text-ink">
                {profile.full_name ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted">
                {t('email')}
              </dt>
              <dd
                className="truncate text-sm font-bold text-ink"
                dir="ltr"
              >
                {profile.email ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted">
                {t('phone')}
              </dt>
              <dd className="text-sm font-bold text-ink" dir="ltr">
                {profile.phone ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted">
                {t('department')}
              </dt>
              <dd className="text-sm font-bold text-ink">
                {profile.department ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted">
                {t('position')}
              </dt>
              <dd className="text-sm font-bold text-ink">
                {profile.position ?? '—'}
              </dd>
            </div>
          </dl>
        </Card>

        <div className="space-y-5">
          <Card className="flex items-center gap-4 p-5">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
              <Wallet className="h-6 w-6" />
            </span>
            <div>
              <p className="text-13 font-semibold text-muted">
                {t('leaveBalance')}
              </p>
              <p className="text-2xl font-bold tabular-nums text-ink">
                {profile.leave_balance != null
                  ? formatNumber(profile.leave_balance, locale)
                  : '—'}
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 text-sm font-bold text-ink">
                  <MessageCircle className="h-4 w-4 text-brand-500" />
                  {t('whatsapp')}
                </p>
                <p className="mt-1 text-13 text-muted">
                  {t('whatsappHint')}
                </p>
              </div>
              <input
                type="checkbox"
                checked={!optOut}
                disabled={savingOptOut}
                onChange={(event) => void changeWhatsApp(!event.target.checked)}
                className="mt-1 h-6 w-11 shrink-0 cursor-pointer appearance-none relative rounded-full bg-control transition-colors checked:bg-gradient-to-r checked:from-brand-500 checked:to-brand-600 after:absolute after:top-0.5 after:start-0.5 after:h-5 after:w-5 after:rounded-full after:bg-surface after:transition-transform after:content-[''] checked:after:translate-x-5 rtl:checked:after:-translate-x-5"
                aria-label={t('whatsapp')}
              />
            </div>
            <p className="mt-2 text-13 text-muted">
              {optOut ? t('whatsappOff') : t('whatsappOn')}
            </p>
          </Card>

          <Card className="p-5">
            <TimeFormatToggle />
          </Card>

          <Card className="p-5">
            <ThemeToggle />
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
          <p className="px-5 pb-5 text-sm text-muted">
            {t('noContract')}
          </p>
        ) : (
          <ul className="divide-y divide-rule">
            {contracts.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              >
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-muted" />
                  <span className="text-sm font-bold text-ink">
                    {tc(c.type)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted">
                    {c.end_date
                      ? tc('expiresOn', {
                          date: formatDate(c.end_date, locale),
                        })
                      : tc('indefinite')}
                  </span>
                  <Badge variant={CONTRACT_STATUS[c.status]}>
                    {tc(`statuses.${c.status}`)}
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
          <ul className="divide-y divide-rule">
            {payslips.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              >
                <span className="text-sm font-bold text-ink">
                  {formatDate(p.period_month, locale)}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-brand-600">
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

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-brand-500" />
            {t('salary')}
          </CardTitle>
        </CardHeader>
        <ul className="divide-y divide-rule">
          {salaryRows.map((row) => (
            <li
              key={row.label}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
            >
              <span className="text-sm text-ink">{row.label}</span>
              <span className="text-sm font-bold text-ink">
                {formatCurrency(row.value, locale)}
              </span>
            </li>
          ))}
          <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <span className="text-sm font-bold text-ink">
              {ts('totalSalary')}
            </span>
            <span className="text-sm font-bold text-brand-600">
              {formatCurrency(salaryTotal, locale)}
            </span>
          </li>
        </ul>
      </Card>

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
