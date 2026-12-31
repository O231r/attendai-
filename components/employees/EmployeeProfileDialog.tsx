'use client';

/**
 * Employee profile sheet (manager/owner view).
 *
 * Shows the whole record — photo, contact details, employment
 * data — and lets a manager change what this person can see.
 * The photo can be set or replaced here, because most staff will
 * never open their own Profile tab.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Briefcase,
  CalendarDays,
  IdCard,
  Mail,
  MapPin,
  Phone,
  UserRound,
} from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { useRouter } from '@/lib/navigation';
import { useDemo } from '@/lib/demo/context';
import {
  demoRemoveEmployee,
  demoTerminateEmployee,
} from '@/lib/demo/store';
import { AvatarEditor } from '@/components/profile/AvatarEditor';
import { EmployeeFormDialog } from '@/components/employees/EmployeeFormDialog';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { formatDate } from '@/lib/dates';
import type { Employee } from '@/lib/supabase/types';

const ROLE_VARIANT: Record<string, 'info' | 'success' | 'default'> = {
  owner: 'success',
  manager: 'info',
  employee: 'default',
};

export function EmployeeProfileDialog({
  employee,
  onClose,
  mode,
  viewerRole,
  viewerId,
  takenEmails,
}: {
  employee: Employee | null;
  onClose: () => void;
  mode: 'demo' | 'live';
  viewerRole: 'owner' | 'manager' | 'employee';
  /** Signed-in person — offering yourself terminate/delete is
   *  pointless, so those actions hide for your own row. */
  viewerId?: string;
  takenEmails: string[];
}) {
  const t = useTranslations('employees');
  const tp = useTranslations('profile');
  const te = useTranslations('errors');
  const router = useRouter();
  const { refreshDemo } = useDemo();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmKind, setConfirmKind] = useState<'terminate' | 'delete' | null>(
    null
  );

  if (!employee) return null;

  const canEdit = viewerRole === 'owner' || viewerRole === 'manager';
  const isSelf = viewerId !== undefined && viewerId === employee.id;
  const targetId = employee.id;
  const targetName = employee.full_name ?? t('noName');

  async function handleTerminate() {
    setBusy(true);
    try {
      if (mode === 'demo') {
        demoTerminateEmployee(targetId);
        refreshDemo();
      } else {
        const { terminateEmployee } = await import('@/app/actions/employees');
        await terminateEmployee(targetId);
        router.refresh();
      }
      toast.success(t('terminateDone'));
      setConfirmKind(null);
      onClose();
    } catch (err) {
      toast.error(te(((err as Error).message || 'unexpected') as never));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    try {
      if (mode === 'demo') {
        demoRemoveEmployee(targetId);
        refreshDemo();
      } else {
        const { deleteEmployee } = await import('@/app/actions/employees');
        await deleteEmployee(targetId);
        router.refresh();
      }
      toast.success(t('deleteDone'));
      setConfirmKind(null);
      onClose();
    } catch (err) {
      toast.error(te(((err as Error).message || 'unexpected') as never));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog
        open={!editing}
        onClose={onClose}
        title={employee.full_name ?? t('noName')}
        description={employee.full_name_ar ?? undefined}
        wide
        footer={
          <>
            <Button type="button" variant="ghost" onClick={onClose}>
              {tp('close')}
            </Button>
            {canEdit && !isSelf && employee.status !== 'terminated' ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setConfirmKind('terminate')}
                disabled={busy}
              >
                {t('terminateEmployee')}
              </Button>
            ) : null}
            {canEdit && !isSelf ? (
              <Button
                type="button"
                variant="danger"
                onClick={() => setConfirmKind('delete')}
                disabled={busy}
              >
                {t('deleteEmployee')}
              </Button>
            ) : null}
            {canEdit ? (
              <Button type="button" onClick={() => setEditing(true)}>
                {t('editEmployee')}
              </Button>
            ) : null}
          </>
        }
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-4">
            <AvatarEditor
              mode={mode}
              kind="avatar"
              src={employee.avatar_url ?? null}
              name={employee.full_name ?? ''}
              employeeId={employee.id}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={ROLE_VARIANT[employee.role] ?? 'default'}>
                {t(`roles.${employee.role}`)}
              </Badge>
              <Badge
                variant={
                  employee.status === 'active'
                    ? 'success'
                    : employee.status === 'inactive'
                      ? 'warning'
                      : 'danger'
                }
              >
                {t(employee.status)}
              </Badge>
            </div>
          </div>

          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Row icon={Mail} label={t('email')} value={employee.email} ltr />
            <Row
              icon={Phone}
              label={t('phone')}
              value={employee.phone}
              ltr
            />
            <Row
              icon={Briefcase}
              label={t('position')}
              value={employee.position}
            />
            <Row
              icon={MapPin}
              label={t('department')}
              value={employee.department}
            />
            <Row
              icon={CalendarDays}
              label={t('hireDate')}
              value={
                employee.hire_date
                  ? formatDate(employee.hire_date, 'en')
                  : null
              }
            />
            <Row
              icon={IdCard}
              label={t('nationalId')}
              value={employee.national_id_iqama}
              ltr
            />
            <Row
              icon={UserRound}
              label={t('nationality')}
              value={employee.nationality}
            />
            <Row
              icon={CalendarDays}
              label={t('leaveBalance')}
              value={
                employee.leave_balance === null
                  ? null
                  : `${employee.leave_balance}`
              }
            />
          </dl>

          {employee.base_salary !== null ? (
            <p className="rounded-xl bg-raised px-4 py-3 text-13 font-semibold text-muted">
              {t('baseSalary')}: {employee.base_salary}
            </p>
          ) : null}
        </div>
      </Dialog>

      {editing ? (
        <EmployeeFormDialog
          open={editing}
          viewerId={viewerId}
          onClose={() => {
            setEditing(false);
            onClose();
          }}
          mode={mode}
          employee={employee}
          takenEmails={takenEmails}
          viewerRole={viewerRole}
        />
      ) : null}
      <ConfirmDialog
        open={confirmKind !== null}
        title={
          confirmKind === 'delete'
            ? t('deleteEmployee')
            : t('terminateEmployee')
        }
        description={
          confirmKind === 'delete'
            ? t('confirmDeleteEmployee', { name: targetName })
            : t('confirmTerminateEmployee', { name: targetName })
        }
        confirmLabel={
          confirmKind === 'delete'
            ? t('deleteEmployee')
            : t('terminateEmployee')
        }
        destructive={confirmKind === 'delete'}
        loading={busy}
        onConfirm={() =>
          void (confirmKind === 'delete' ? handleDelete() : handleTerminate())
        }
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}

function Row({
  icon: Icon,
  label,
  value,
  ltr,
}: {
  icon: typeof Mail;
  label: string;
  value: string | null | undefined;
  ltr?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </dt>
      <dd
        className="mt-0.5 truncate text-sm font-bold text-ink"
        dir={ltr ? 'ltr' : undefined}
      >
        {value || '—'}
      </dd>
    </div>
  );
}