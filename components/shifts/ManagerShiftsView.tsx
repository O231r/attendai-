'use client';

/**
 * Weekly shift planner (FR-4.1–4.4).
 *
 * Desktop: drag a template onto a person/day cell, or click the cell
 * for the same dialog. Mobile: tap the cell and choose from a native
 * select. A leave day cannot receive a shift; the server enforces the
 * same rule.
 */
import { useMemo, useState, type DragEvent, type FormEvent } from 'react';
import { useRouter } from '@/lib/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Plus,
  Save,
  SearchX,
  Trash2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Dialog } from '@/components/ui/dialog';
import { Avatar } from '@/components/shared/Avatar';
import { EmptyState } from '@/components/shared/EmptyState';
import {
  FilterBar,
  FilterField,
  SearchField,
} from '@/components/shared/FilterControls';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { useDemo } from '@/lib/demo/context';
import {
  demoAddShift,
  demoAssignShift,
  demoDeleteShift,
  demoRemoveAssignment,
} from '@/lib/demo/store';
import {
  assignShift,
  createShift,
  deleteShift,
  removeAssignment,
} from '@/app/actions/shifts';
import {
  addDaysIso,
  approvedLeaveOnDate,
  formatWeekRange,
  isWeekend,
  plannerRows,
  shiftDurationMinutes,
  shiftTimeLabel,
  startOfWeekIso,
  weekDates,
  type PlannerPerson,
} from '@/lib/shifts/rules';
import {
  formatDate,
  formatMinutes,
  formatNumber,
  todayInZone,
  weekdayShort,
} from '@/lib/dates';
import type {
  Branch,
  Employee,
  LeaveRequest,
  Shift,
  ShiftAssignment,
} from '@/lib/supabase/types';

const SHIFT_ERROR_KEYS: Record<string, string> = {
  employee_inactive: 'inactive',
  shift_missing: 'missing',
  leave_overlap: 'leaveOverlap',
  employee_missing: 'missingEmployee',
  invalid_shift_time: 'invalidTime',
  invalid_shift_name: 'invalidName',
  shift_in_use: 'inUse',
  invalid_assignment: 'invalidAssignment',
  branch_missing: 'missingBranch',
  permission_denied: 'permissionDenied',
  unauthorized: 'unauthorized',
  not_manager: 'notManager',
  profile_missing: 'profileMissing',
};

export function ManagerShiftsView({
  employees,
  shifts,
  assignments,
  leaves,
  branches,
  initialWeekStart,
  weekendDays = [5, 6],
}: {
  employees: Employee[];
  shifts: Shift[];
  assignments: ShiftAssignment[];
  leaves: LeaveRequest[];
  branches: Branch[];
  initialWeekStart: string;
  weekendDays?: number[];
}) {
  const t = useTranslations('shifts');
  const te = useTranslations('errors');
  const locale = useLocale();
  const router = useRouter();
  const { isDemo, refreshDemo } = useDemo();
  const [weekStart, setWeekStart] = useState(initialWeekStart);
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('all');
  const [sort, setSort] = useState<'name' | 'nameDesc' | 'department'>('name');
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{
    employeeId: string;
    date: string;
    assignmentId: string | null;
  } | null>(null);
  const [dialogShift, setDialogShift] = useState('');
  const [dialogBranch, setDialogBranch] = useState('');
  const [busy, setBusy] = useState(false);
  const [shiftToDelete, setShiftToDelete] = useState<Shift | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newShift, setNewShift] = useState({
    name: '',
    start_time: '08:00',
    end_time: '17:00',
    grace_minutes: '15',
  });

  const dates = weekDates(weekStart);
  const today = todayInZone();
  const weekend = weekendDays;
  const departments = useMemo(
    () =>
      [...new Set(employees.map((employee) => employee.department).filter(Boolean))].sort() as string[],
    [employees]
  );

  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    let next = plannerRows(employees, dates, assignments);
    if (text) {
      next = next.filter((row) =>
        `${row.employee.full_name ?? ''} ${row.employee.email ?? ''} ${
          row.employee.position ?? ''
        }`
          .toLowerCase()
          .includes(text)
      );
    }
    if (department !== 'all') {
      next = next.filter((row) => row.employee.department === department);
    }
    next.sort((a, b) => {
      if (sort === 'department') {
        return (
          (a.employee.department ?? '').localeCompare(
            b.employee.department ?? ''
          ) || nameOf(a).localeCompare(nameOf(b))
        );
      }
      const direction = sort === 'nameDesc' ? -1 : 1;
      return direction * nameOf(a).localeCompare(nameOf(b));
    });
    return next;
  }, [employees, assignments, dates, query, department, sort]);

  function showError(error: unknown) {
    const code = error instanceof Error ? error.message : 'unexpected';
    const key = SHIFT_ERROR_KEYS[code];
    toast.error(key ? t(`errors.${key}` as never) : te('unexpected'));
  }

  function openCell(row: PlannerPerson, date: string) {
    const existing = row.assignments[date];
    const leave = approvedLeaveOnDate(row.employee.id, date, leaves);
    if (leave) {
      toast.error(t('errors.leaveDay', { type: t(`leaveType.${leave.type}` as never) }));
      return;
    }
    setDialog({
      employeeId: row.employee.id,
      date,
      assignmentId: existing?.id ?? null,
    });
    setDialogShift(existing?.shift_id ?? shifts[0]?.id ?? '');
    setDialogBranch(
      existing?.branch_id ?? branches[0]?.id ?? ''
    );
  }

  async function saveAssignment(event: FormEvent) {
    event.preventDefault();
    if (!dialog || !dialogShift) return;
    setBusy(true);
    try {
      const payload = {
        employee_id: dialog.employeeId,
        shift_id: dialogShift,
        branch_id: dialogBranch || null,
        work_date: dialog.date,
      };
      if (isDemo) {
        demoAssignShift(payload);
        refreshDemo();
      } else {
        await assignShift(payload);
        router.refresh();
      }
      toast.success(t('assignmentSaved'));
      setDialog(null);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function removeCurrentAssignment() {
    if (!dialog?.assignmentId) return;
    setBusy(true);
    try {
      if (isDemo) {
        demoRemoveAssignment(dialog.assignmentId);
        refreshDemo();
      } else {
        await removeAssignment(dialog.assignmentId);
        router.refresh();
      }
      toast.success(t('assignmentRemoved'));
      setDialog(null);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  function onDragStart(
    event: DragEvent<HTMLDivElement>,
    shift: Shift
  ) {
    event.dataTransfer.setData('application/attendai-shift', shift.id);
    event.dataTransfer.effectAllowed = 'copy';
  }

  async function onDrop(
    event: DragEvent<HTMLButtonElement>,
    row: PlannerPerson,
    date: string
  ) {
    event.preventDefault();
    setDragOver(null);
    const shiftId = event.dataTransfer.getData('application/attendai-shift');
    if (!shiftId) return;
    const existing = row.assignments[date];
    setBusy(true);
    try {
      const payload = {
        employee_id: row.employee.id,
        shift_id: shiftId,
        branch_id: existing?.branch_id ?? branches[0]?.id ?? null,
        work_date: date,
      };
      if (isDemo) {
        demoAssignShift(payload);
        refreshDemo();
      } else {
        await assignShift(payload);
        router.refresh();
      }
      toast.success(t('assignmentSaved'));
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function saveNewShift(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const payload = {
        name: newShift.name,
        start_time: newShift.start_time,
        end_time: newShift.end_time,
        grace_minutes: Number(newShift.grace_minutes || 0),
      };
      if (isDemo) {
        demoAddShift(payload);
        refreshDemo();
      } else {
        await createShift(payload);
        router.refresh();
      }
      toast.success(t('shiftCreated'));
      setAddOpen(false);
      setNewShift({
        name: '',
        start_time: '08:00',
        end_time: '17:00',
        grace_minutes: '15',
      });
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function removeTemplate(shift: Shift) {
    setDeleteBusy(true);
    try {
      if (isDemo) {
        demoDeleteShift(shift.id);
        refreshDemo();
      } else {
        await deleteShift(shift.id);
        router.refresh();
      }
      toast.success(t('shiftDeleted'));
      setShiftToDelete(null);
    } catch (error) {
      showError(error);
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <ConfirmDialog
        open={shiftToDelete !== null}
        title={t('deleteShift')}
        description={t('confirmDeleteShift', {
          name: shiftToDelete?.name ?? '',
        })}
        confirmLabel={t('deleteShift')}
        destructive
        loading={deleteBusy}
        onConfirm={() => {
          if (shiftToDelete) void removeTemplate(shiftToDelete);
        }}
        onCancel={() => setShiftToDelete(null)}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t('title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('plannerSubtitle')}</p>
        </div>
        <Button type="button" onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" />
          {t('addShift')}
        </Button>
      </div>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              onClick={() => setWeekStart((value) => addDaysIso(value, -7))}
              aria-label={t('previousWeek')}
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setWeekStart(startOfWeekIso(today))}
            >
              {t('thisWeek')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              onClick={() => setWeekStart((value) => addDaysIso(value, 7))}
              aria-label={t('nextWeek')}
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </Button>
          </div>
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <CalendarDays className="h-4 w-4 text-brand-500" />
            {formatWeekRange(weekStart, locale)}
          </div>
        </div>

        <div className="flex flex-wrap gap-2" aria-label={t('templates')}>
          {shifts.map((shift) => (
            <div
              key={shift.id}
              draggable
              onDragStart={(event) => onDragStart(event, shift)}
              className="group flex cursor-grab items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2 shadow-sm active:cursor-grabbing"
              title={t('dragHint')}
            >
              <GripVertical className="h-3.5 w-3.5 text-faint" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-ink">
                  {shift.name}
                </p>
                <p className="text-13 text-muted">
                  <bdi dir="ltr">{shiftTimeLabel(shift)}</bdi> ·{" "}
                  {formatMinutes(shiftDurationMinutes(shift), locale)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShiftToDelete(shift)}
                className="rounded-lg p-1 text-faint opacity-70 transition hover:bg-neg-bg hover:text-negative group-hover:opacity-100"
                aria-label={t('deleteShift')}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {shifts.length === 0 && (
            <p className="text-sm text-muted">{t('noTemplates')}</p>
          )}
        </div>
        <p className="text-13 text-muted">{t('dragHint')}</p>
      </Card>

      <FilterBar>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={t('searchEmployee')}
        />
        <FilterField label={t('department')}>
          <Select
            value={department}
            onChange={(event) => setDepartment(event.target.value)}
          >
            <option value="all">{t('allDepartments')}</option>
            {departments.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </FilterField>
        <FilterField label={t('sort')}>
          <Select
            value={sort}
            onChange={(event) => setSort(event.target.value as typeof sort)}
          >
            <option value="name">{t('nameAsc')}</option>
            <option value="nameDesc">{t('nameDesc')}</option>
            <option value="department">{t('departmentSort')}</option>
          </Select>
        </FilterField>
      </FilterBar>

      {rows.length === 0 ? (
        <Card className="p-0">
          <EmptyState
            icon={SearchX}
            title={t('noEmployees')}
            hint={t('noEmployeesHint')}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-sm">
              <caption className="sr-only">{t('plannerSubtitle')}</caption>
              <thead>
                <tr className="border-b border-rule bg-raised/80">
                  <th className="sticky start-0 z-20 min-w-52 bg-raised px-4 py-3 text-start text-xs font-semibold text-muted">
                    {t('employee')}
                  </th>
                  {dates.map((date) => {
                    const isToday = date === today;
                    return (
                      <th
                        key={date}
                        className={`min-w-32 px-2 py-3 text-center text-xs font-semibold ${
                          isWeekend(date, weekend)
                            ? 'bg-raised/70 text-muted'
                            : 'text-muted'
                        }`}
                      >
                        <span className={isToday ? 'text-brand-700' : ''}>
                          {weekdayShort(date, locale)}
                        </span>
                        <span
                          className={`mt-0.5 block text-xs font-medium ${
                            isToday ? 'text-brand-600' : 'text-muted'
                          }`}
                        >
                          {formatNumber(Number(date.slice(8, 10)), locale)}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.employee.id} className="border-b border-rule">
                    <td className="sticky start-0 z-10 bg-surface px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          name={nameOf(row)}
                          src={row.employee.avatar_url}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">
                            {nameOf(row)}
                          </p>
                          <p className="truncate text-13 text-muted">
                            {row.employee.position ?? row.employee.department ?? '—'}
                          </p>
                        </div>
                      </div>
                    </td>
                    {dates.map((date) => {
                      const assignment = row.assignments[date];
                      const shift = assignment
                        ? shifts.find((item) => item.id === assignment.shift_id)
                        : null;
                      const leave = approvedLeaveOnDate(
                        row.employee.id,
                        date,
                        leaves
                      );
                      const key = `${row.employee.id}:${date}`;
                      const isToday = date === today;
                      return (
                        <td
                          key={date}
                          className={`p-1.5 align-top ${
                            isWeekend(date, weekend) ? 'bg-raised/70' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => openCell(row, date)}
                            onDragOver={(event) => {
                              event.preventDefault();
                              setDragOver(key);
                            }}
                            onDragLeave={() => setDragOver(null)}
                            onDrop={(event) => void onDrop(event, row, date)}
                            disabled={busy}
                            aria-label={`${nameOf(row)} — ${formatDate(
                              date,
                              locale
                            )}`}
                            className={`min-h-16 w-full rounded-xl border p-2 text-start transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${
                              dragOver === key
                                ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-200'
                                : leave
                                  ? 'border-note-line bg-note-bg'
                                  : assignment
                                    ? 'border-brand-100 bg-brand-50/60 hover:border-brand-300'
                                    : 'border-dashed border-line hover:border-brand-300 hover:bg-raised'
                            } ${isToday ? 'ring-1 ring-brand-200' : ''}`}
                          >
                            {leave ? (
                              <span className="flex items-center gap-1 text-xs font-semibold text-note-ink">
                                <CalendarDays className="h-3.5 w-3.5" />
                                {t('onLeave')}
                              </span>
                            ) : shift ? (
                              <span className="block space-y-1">
                                <span className="block truncate text-xs font-bold text-brand-800">
                                  {shift.name}
                                </span>
                                <span className="block text-xs text-brand-600">
                                  <bdi dir="ltr">{shiftTimeLabel(shift)}</bdi>
                                </span>
                                {shiftDurationMinutes(shift) >= 0 && (
                                  <span className="block text-13 text-muted">
                                    {formatMinutes(shiftDurationMinutes(shift), locale)}
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="flex min-h-12 items-center justify-center text-faint">
                                <Plus className="h-4 w-4" />
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={t('assignTitle')}
        description={
          dialog
            ? `${employees.find((employee) => employee.id === dialog.employeeId)?.full_name ?? ''} · ${formatDate(
                dialog.date,
                locale
              )}`
            : undefined
        }
        footer={
          <>
            {dialog?.assignmentId && (
              <Button
                type="button"
                variant="danger"
                onClick={() => void removeCurrentAssignment()}
                disabled={busy}
              >
                <Trash2 className="h-4 w-4" />
                {t('removeAssignment')}
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={() => setDialog(null)}>
              {t('cancel')}
            </Button>
            <Button type="submit" form="assign-shift-form" disabled={busy}>
              <Save className="h-4 w-4" />
              {t('saveAssignment')}
            </Button>
          </>
        }
      >
        <form id="assign-shift-form" onSubmit={saveAssignment} className="space-y-4">
          <div>
            <Label htmlFor="assign-shift">{t('shift')}</Label>
            <Select
              id="assign-shift"
              value={dialogShift}
              onChange={(event) => setDialogShift(event.target.value)}
              required
            >
              <option value="">{t('chooseShift')}</option>
              {shifts.map((shift) => (
                <option key={shift.id} value={shift.id}>
                  {shift.name} ({shiftTimeLabel(shift)})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="assign-branch">{t('branch')}</Label>
            <Select
              id="assign-branch"
              value={dialogBranch}
              onChange={(event) => setDialogBranch(event.target.value)}
            >
              <option value="">{t('noBranch')}</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </Select>
          </div>
          <p className="text-13 text-muted">{t('conflictHint')}</p>
        </form>
      </Dialog>

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={t('addShift')}
        description={t('addShiftHint')}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" form="new-shift-form" disabled={busy}>
              <Plus className="h-4 w-4" />
              {t('createShift')}
            </Button>
          </>
        }
      >
        <form id="new-shift-form" onSubmit={saveNewShift} className="space-y-4">
          <div>
            <Label htmlFor="new-shift-name">{t('shiftName')}</Label>
            <Input
              id="new-shift-name"
              value={newShift.name}
              onChange={(event) =>
                setNewShift((value) => ({ ...value, name: event.target.value }))
              }
              placeholder={t('shiftNamePlaceholder')}
              required
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="new-shift-start">{t('startTime')}</Label>
              <Input
                id="new-shift-start"
                type="time"
                value={newShift.start_time}
                onChange={(event) =>
                  setNewShift((value) => ({
                    ...value,
                    start_time: event.target.value,
                  }))
                }
                required
              />
            </div>
            <div>
              <Label htmlFor="new-shift-end">{t('endTime')}</Label>
              <Input
                id="new-shift-end"
                type="time"
                value={newShift.end_time}
                onChange={(event) =>
                  setNewShift((value) => ({
                    ...value,
                    end_time: event.target.value,
                  }))
                }
                required
              />
            </div>
          </div>
          <div>
            <Label htmlFor="new-shift-grace">{t('graceMinutes')}</Label>
            <Input
              id="new-shift-grace"
              type="number"
              min={0}
              max={120}
              value={newShift.grace_minutes}
              onChange={(event) =>
                setNewShift((value) => ({
                  ...value,
                  grace_minutes: event.target.value,
                }))
              }
            />
          </div>
          <p className="text-13 text-muted">{t('overnightHint')}</p>
        </form>
      </Dialog>
    </div>
  );
}

function nameOf(row: PlannerPerson): string {
  return row.employee.full_name ?? row.employee.email ?? '—';
}
