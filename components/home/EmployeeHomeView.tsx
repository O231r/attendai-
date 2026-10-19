'use client';

/**
 * Employee home view (FR-2.1, FR-3.1, FR-4.2).
 * In Demo Mode the data is read directly from the
 * demo store so mutations re-render immediately;
 * in Live Mode it comes from the server-rendered
 * props.
 */
import { useLocale } from 'next-intl';
import { useTranslations } from 'next-intl';
import { CalendarDays, MoonStar, Sun } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/shared/Avatar';
import { CheckInCard } from './CheckInCard';
import { BreakCard } from './BreakCard';
import { ShiftCountdown } from './ShiftCountdown';
import { formatDate, formatHijri, toDateInputValue } from '@/lib/dates';
import { useDemo } from '@/lib/demo/context';
import { selectDemoMyTodayData } from '@/lib/data/demo';
import type {
  AttendanceLog,
  Branch,
  Company,
  Employee,
  Shift,
  BreakRow,
} from '@/lib/supabase/types';

export interface EmployeeHomeData {
  profile: Employee;
  company: Company;
  shift: Shift | null;
  branch: Branch | null;
  log: AttendanceLog | null;
  openBreak: BreakRow | null;
}

export function EmployeeHomeView({
  mode,
  data: serverData,
}: {
  mode: 'demo' | 'live';
  /** Ignored in demo mode — data comes from the demo store. */
  data: EmployeeHomeData;
}) {
  const t = useTranslations('home');
  const locale = useLocale();
  const { demo } = useDemo();

  const data: EmployeeHomeData =
    mode === 'demo' && demo
      ? selectDemoMyTodayData(demo)
      : serverData;

  const today = toDateInputValue(new Date());
  const hour = new Date().getHours();
  const greeting =
    hour < 12
      ? t('greetingMorning')
      : hour < 17
        ? t('greetingAfternoon')
        : t('greetingEvening');

  const status =
    data.log?.check_out_at
      ? 'checkedOut'
      : data.log?.check_in_at
        ? 'checkedIn'
        : 'notCheckedIn';

  return (
    <div className="space-y-5">
      {/* Greeting header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-500">
            <Avatar
              src={data.company.logo_url ?? null}
              name={data.company.name}
              id={data.company.id}
              size="xs"
              shape="square"
              className="bg-white"
            />
            {data.company.name}
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {greeting}, {data.profile.full_name?.split(' ')[0] ?? ''}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {formatDate(new Date().toISOString(), locale)} ·{' '}
            {t('hijriDate')}: {formatHijri(new Date(), locale)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {status === 'checkedIn' ? (
            <Badge variant="success">{t('checkedIn')}</Badge>
          ) : status === 'checkedOut' ? (
            <Badge>{t('checkedOut')}</Badge>
          ) : (
            <Badge variant="warning">{t('notCheckedIn')}</Badge>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <CheckInCard
            mode={mode}
            log={data.log}
            branch={data.branch}
          />
          <BreakCard mode={mode} openBreak={data.openBreak} />
        </div>
        <div className="space-y-5">
          <ShiftCountdown shift={data.shift} workDate={today} />

          <Card className="p-6">
            <div className="mb-3 flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-brand-500" />
              <span className="text-sm font-bold text-slate-700">
                {t('today')}
              </span>
            </div>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">
                  {t('shift')}
                </dt>
                <dd className="font-semibold text-slate-800">
                  {data.shift?.name ?? '—'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">
                  {t('workArea')}
                </dt>
                <dd className="font-semibold text-slate-800">
                  {data.branch?.name ?? '—'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">
                  {t('checkedIn')}
                </dt>
                <dd className="font-semibold text-slate-800">
                  {data.log?.check_in_at
                    ? new Date(data.log.check_in_at).toLocaleTimeString(
                        locale === 'ar' ? 'ar-SA' : 'en-GB',
                        { hour: '2-digit', minute: '2-digit' }
                      )
                    : '—'}
                </dd>
              </div>
            </dl>
          </Card>

          <div className="flex items-start gap-2 rounded-2xl border border-brand-100 bg-brand-50/60 p-4">
            {hour < 17 ? (
              <Sun className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
            ) : (
              <MoonStar className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
            )}
            <p className="text-[11px] leading-relaxed text-brand-800">
              {t('biometricNote')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
