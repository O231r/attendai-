'use client';

/**
 * Add / edit an employee, and grant them access (FR-1.4, FR-7.1).
 *
 * One form serves both jobs on purpose: adding someone and
 * changing what they can see are the same row in `employees`, and
 * two forms would let the two drift apart.
 *
 * Access is a role, not a permission matrix — the spec has exactly
 * three (`owner`, `manager`, `employee`) enforced by RLS, so the UI
 * offers exactly those. The owner is locked: a company with no
 * owner cannot be administered, and the database has the same
 * guard.
 */
import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { FormField } from '@/components/shared/FormField';
import { useDemo } from '@/lib/demo/context';
import { demoAddEmployee, demoUpdateEmployee } from '@/lib/demo/store';
import type { Employee } from '@/lib/supabase/types';

const ROLES = ['owner', 'manager', 'employee'] as const;
type Role = (typeof ROLES)[number];

export function EmployeeFormDialog({
  open,
  onClose,
  mode,
  employee,
  /** ids that already have an account — email must stay unique. */
  takenEmails,
  viewerRole,
  viewerId,
}: {
  open: boolean;
  onClose: () => void;
  mode: 'demo' | 'live';
  /** null = adding a new person, otherwise editing. */
  employee: Employee | null;
  takenEmails: string[];
  viewerRole: Role;
  /** Signed-in person — salary fields hide for your own row
   *  (the database blocks self-raises anyway). */
  viewerId?: string;
}) {
  const t = useTranslations('employees');
  const tf = useTranslations('setup');
  const te = useTranslations('errors');
  const { refreshDemo } = useDemo();

  const editing = employee !== null;
  // Salary is visible to owner/manager viewers, except: a
  // manager never sees/edits the owner's salary here, and
  // nobody edits their own salary through this form. The
  // server + DB guard enforce the same rules regardless.
  const canSeeSalary =
    viewerRole !== 'employee' &&
    !(employee && employee.role === 'owner' && viewerRole !== 'owner') &&
    !(
      employee &&
      viewerId !== undefined &&
      employee.id === viewerId
    );
  const [form, setForm] = useState(() => blank(employee));
  const [busy, setBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [salaryErrorField, setSalaryErrorField] = useState<string | null>(
    null
  );

  function set<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    if (key === 'password') setPasswordError(null);
    if (
      key === 'base_salary' ||
      key === 'housing_allowance' ||
      key === 'transport_allowance' ||
      key === 'other_allowance'
    ) {
      setSalaryErrorField(null);
    }
  }

  // Re-seed the form whenever the dialog opens on a different
  // employee, otherwise edits leak between rows.
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const key = open ? (employee?.id ?? 'new') : null;
  if (open && key !== openedFor) {
    setOpenedFor(key);
    setForm(blank(employee));
  }
  if (!open && openedFor !== null) setOpenedFor(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const name = form.full_name.trim();
    const email = form.email.trim().toLowerCase();

    if (!name) {
      toast.error(te('required_field'));
      return;
    }
    if (!email) {
      toast.error(te('required_field'));
      return;
    }
    // A manager may leave the address alone while editing, so the
    // row's OWN current address does not count as a conflict.
    const own = employee?.email?.toLowerCase() ?? null;
    const others = own ? takenEmails.filter((x) => x !== own) : takenEmails;
    if (others.includes(email)) {
      toast.error(te('email_taken'));
      return;
    }
    // Only the owner may mint another owner; a manager cannot
    // escalate anyone (and the database refuses it too).
    if (form.role === 'owner' && viewerRole !== 'owner') {
      toast.error(te('forbidden'));
      return;
    }

    const needsPassword = mode === 'live' && !employee;
    if (needsPassword && form.password.length < 8) {
      setPasswordError(te('password_short'));
      return;
    }
    // Editing: the field is optional — blank keeps the current
    // password, a filled value must meet the same minimum.
    if (employee && form.password && form.password.length < 8) {
      setPasswordError(te('password_short'));
      return;
    }

    const amounts = [
      form.base_salary,
      form.housing_allowance,
      form.transport_allowance,
      form.other_allowance,
    ].map(parseAmount);
    const salaryFieldNames = [
      'base_salary',
      'housing_allowance',
      'transport_allowance',
      'other_allowance',
    ] as const;
    const badAmountIndex = amounts.findIndex((a) => a === 'invalid');
    if (canSeeSalary && badAmountIndex >= 0) {
      setSalaryErrorField(salaryFieldNames[badAmountIndex]);
      return;
    }
    const [baseSalary, housingAllowance, transportAllowance, otherAllowance] =
      amounts as (number | null)[];

    setBusy(true);
    try {
      if (mode === 'demo') {
        if (employee) {
          demoUpdateEmployee(employee.id, {
            full_name: name,
            full_name_ar: form.full_name_ar.trim() || null,
            email,
            phone: form.phone.trim() || null,
            department: form.department.trim() || null,
            position: form.position.trim() || null,
            role: form.role,
            nationality: form.nationality.trim() || null,
            national_id_iqama: form.national_id_iqama.trim() || null,
            hire_date: form.hire_date || null,
            status: form.status,
            ...(canSeeSalary
              ? {
                  base_salary: baseSalary,
                  housing_allowance: housingAllowance ?? 0,
                  transport_allowance: transportAllowance ?? 0,
                  other_allowance: otherAllowance ?? 0,
                }
              : {}),
          });
        } else {
          demoAddEmployee({
            full_name: name,
            full_name_ar: form.full_name_ar.trim() || null,
            email,
            phone: form.phone.trim() || null,
            department: form.department.trim() || null,
            position: form.position.trim() || null,
            role: form.role,
            nationality: form.nationality.trim() || null,
            national_id_iqama: form.national_id_iqama.trim() || null,
            hire_date: form.hire_date || null,
            status: form.status,
            ...(canSeeSalary
              ? {
                  base_salary: baseSalary,
                  housing_allowance: housingAllowance,
                  transport_allowance: transportAllowance,
                  other_allowance: otherAllowance,
                }
              : {}),
          });
        }
        refreshDemo();
      } else {
        const { saveEmployee } = await import('@/app/actions/employees');
        await saveEmployee({
          id: employee?.id ?? null,
          full_name: name,
          full_name_ar: form.full_name_ar.trim() || null,
          email,
          phone: form.phone.trim() || null,
          department: form.department.trim() || null,
          position: form.position.trim() || null,
          role: form.role,
          status: form.status,
          password: form.password || undefined,
          ...(canSeeSalary
            ? {
                base_salary: baseSalary,
                housing_allowance: housingAllowance,
                transport_allowance: transportAllowance,
                other_allowance: otherAllowance,
              }
            : {}),
        });
      }
      toast.success(editing ? t('updated') : t('added'));
      onClose();
    } catch (err) {
      toast.error(te(((err as Error).message || 'unexpected') as never));
    } finally {
      setBusy(false);
    }
  }

  const roles = viewerRole === 'owner' ? ROLES : (['manager', 'employee'] as const);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? t('editEmployee') : t('addEmployee')}
      description={editing ? undefined : t('addEmployeeHint')}
      wide
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {tf('cancel')}
          </Button>
          <Button type="submit" form="employee-form" loading={busy}>
            {editing ? t('save') : t('addEmployee')}
          </Button>
        </>
      }
    >
      <form id="employee-form" onSubmit={onSubmit} className="space-y-4">
        {/* The photo is set from the employee's own Profile tab, not
            here: AvatarEditor writes to the *signed-in* row, so
            using it on this form would overwrite the manager's own
            picture with the new hire's. */}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t('fullName')} required htmlFor="emp-full-name">
            <Input
              id="emp-full-name"
              value={form.full_name}
              onChange={(e) => set('full_name', e.target.value)}
              placeholder="Sara Al-Qahtani"
            />
          </FormField>
          <FormField label={t('fullNameAr')} htmlFor="emp-full-name-ar">
            <Input
              id="emp-full-name-ar"
              value={form.full_name_ar}
              onChange={(e) => set('full_name_ar', e.target.value)}
              dir="rtl"
              placeholder="سارة القحطاني"
            />
          </FormField>
          <FormField label={t('email')} required htmlFor="emp-email">
            <Input
              id="emp-email"
              type="email"
              value={form.email}
              onChange={(e) => set('email', e.target.value)}
              dir="ltr"
              placeholder="sara@example.com"
            />
          </FormField>
          {mode === 'live' && !editing ? (
            <FormField
              label={t('password')}
              required
              htmlFor="emp-password"
              error={passwordError ?? undefined}
            >
              <Input
                id="emp-password"
                type="text"
                value={form.password}
                onChange={(e) => set('password', e.target.value)}
                dir="ltr"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
              />
            </FormField>
          ) : null}
          {mode === 'live' && editing ? (
            <FormField
              label={t('newPassword')}
              htmlFor="emp-password"
              hint={t('newPasswordHint')}
              error={passwordError ?? undefined}
            >
              <Input
                id="emp-password"
                type="text"
                value={form.password}
                onChange={(e) => set('password', e.target.value)}
                dir="ltr"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
              />
            </FormField>
          ) : null}
          <FormField label={t('phone')} htmlFor="emp-phone">
            <Input
              id="emp-phone"
              value={form.phone}
              onChange={(e) => set('phone', e.target.value)}
              dir="ltr"
              placeholder="+9665xxxxxxxx"
            />
          </FormField>
          <FormField label={t('department')} htmlFor="emp-department">
            <Input
              id="emp-department"
              value={form.department}
              onChange={(e) => set('department', e.target.value)}
            />
          </FormField>
          <FormField label={t('position')} htmlFor="emp-position">
            <Input
              id="emp-position"
              value={form.position}
              onChange={(e) => set('position', e.target.value)}
            />
          </FormField>
        </div>

        <fieldset className="rounded-2xl border border-brand-100 bg-brand-50/50 p-4">
          <legend className="px-1 text-sm font-semibold text-brand-700">
            {t('access')}
          </legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('role')} htmlFor="emp-role">
              <Select
                id="emp-role"
                value={form.role}
                onChange={(e) => set('role', e.target.value as Role)}
              >
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {t(`roles.${r}`)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label={t('status')} htmlFor="emp-status">
              <Select
                id="emp-status"
                value={form.status}
                onChange={(e) =>
                  set('status', e.target.value as Form['status'])
                }
              >
                {(['active', 'inactive', 'terminated'] as const).map((s) => (
                  <option key={s} value={s}>
                    {t(s)}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <p className="mt-3 text-13 leading-relaxed text-muted">
            {t(`roles.${form.role}Desc`)}
          </p>
        </fieldset>

        {canSeeSalary ? (
          <fieldset className="rounded-2xl border border-line p-4">
            <legend className="px-1 text-sm font-semibold text-ink">
              {t('salary')}
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('baseSalary')}
                htmlFor="emp-base-salary"
                error={
                  salaryErrorField === 'base_salary'
                    ? te('invalid_salary')
                    : undefined
                }
              >
                <Input
                  id="emp-base-salary"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  dir="ltr"
                  value={form.base_salary}
                  onChange={(e) => set('base_salary', e.target.value)}
                />
              </FormField>
              <FormField
                label={t('housingAllowance')}
                htmlFor="emp-housing-allowance"
                error={
                  salaryErrorField === 'housing_allowance'
                    ? te('invalid_salary')
                    : undefined
                }
              >
                <Input
                  id="emp-housing-allowance"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  dir="ltr"
                  value={form.housing_allowance}
                  onChange={(e) => set('housing_allowance', e.target.value)}
                />
              </FormField>
              <FormField
                label={t('transportAllowance')}
                htmlFor="emp-transport-allowance"
                error={
                  salaryErrorField === 'transport_allowance'
                    ? te('invalid_salary')
                    : undefined
                }
              >
                <Input
                  id="emp-transport-allowance"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  dir="ltr"
                  value={form.transport_allowance}
                  onChange={(e) => set('transport_allowance', e.target.value)}
                />
              </FormField>
              <FormField
                label={t('otherAllowance')}
                htmlFor="emp-other-allowance"
                error={
                  salaryErrorField === 'other_allowance'
                    ? te('invalid_salary')
                    : undefined
                }
              >
                <Input
                  id="emp-other-allowance"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  dir="ltr"
                  value={form.other_allowance}
                  onChange={(e) => set('other_allowance', e.target.value)}
                />
              </FormField>
            </div>
          </fieldset>
        ) : null}
      </form>
    </Dialog>
  );
}


interface Form {
  full_name: string;
  full_name_ar: string;
  email: string;
  password: string;
  phone: string;
  department: string;
  position: string;
  role: Role;
  status: 'active' | 'inactive' | 'terminated';
  nationality: string;
  national_id_iqama: string;
  hire_date: string;
  base_salary: string;
  housing_allowance: string;
  transport_allowance: string;
  other_allowance: string;
}

/** Blank = null (cleared); anything non-numeric/negative is
 *  flagged so the caller can show the translated error. */
function parseAmount(value: string): number | null | 'invalid' {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : 'invalid';
}

function blank(e: Employee | null): Form {
  return {
    full_name: e?.full_name ?? '',
    full_name_ar: e?.full_name_ar ?? '',
    email: e?.email ?? '',
    password: '',
    phone: e?.phone ?? '',
    department: e?.department ?? '',
    position: e?.position ?? '',
    role: (e?.role as Role) ?? 'employee',
    status: (e?.status as Form['status']) ?? 'active',
    nationality: e?.nationality ?? 'Saudi',
    national_id_iqama: e?.national_id_iqama ?? '',
    hire_date: e?.hire_date ?? '',
    base_salary:
      e?.base_salary === null || e?.base_salary === undefined
        ? ''
        : String(e.base_salary),
    housing_allowance: e?.housing_allowance ? String(e.housing_allowance) : '',
    transport_allowance: e?.transport_allowance
      ? String(e.transport_allowance)
      : '',
    other_allowance: e?.other_allowance ? String(e.other_allowance) : '',
  };
}