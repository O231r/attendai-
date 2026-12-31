'use client';

/**
 * Add / edit a contract (FR-8.1, FR-8.3).
 *
 * The Saudi rules live in lib/contracts/rules.ts, not here: an
 * indefinite contract has no end date, and probation is clamped
 * to the 90–180 day window the Labor Law allows. The form shows
 * that consequence before saving, because "your 365-day probation
 * became 180" is much easier to accept than a rejected save.
 */
import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDemo } from '@/lib/demo/context';
import {
  demoAddContract,
  demoUpdateContract,
} from '@/lib/demo/store';
import {
  normalizeEndDate,
  normalizeProbation,
  PROBATION_MAX_DAYS,
  PROBATION_MIN_DAYS,
  validateContract,
  type ContractProblem,
} from '@/lib/contracts/rules';
import { todayInZone } from '@/lib/dates';
import type { Contract, Employee } from '@/lib/supabase/types';

const PROBLEMS: Record<ContractProblem, string> = {
  employee_required: 'errors.employee_required',
  start_date_required: 'errors.start_date_required',
  end_date_required: 'errors.end_date_required',
  end_before_start: 'errors.end_before_start',
  probation_out_of_range: 'errors.probation_out_of_range',
  indefinite_has_end: 'errors.indefinite_has_end',
  probation_exceeds_contract: 'errors.probation_exceeds_contract',
};

export function ContractFormDialog({
  open,
  onClose,
  mode,
  contract,
  employees,
}: {
  open: boolean;
  onClose: () => void;
  mode: 'demo' | 'live';
  /** null = adding a new contract. */
  contract: Contract | null;
  employees: Employee[];
}) {
  const t = useTranslations('contracts');
  const te = useTranslations('errors');
  const { refreshDemo } = useDemo();

  const editing = contract !== null;
  const [employeeId, setEmployeeId] = useState('');
  const [type, setType] = useState<'fixed' | 'indefinite'>('fixed');
  const [startDate, setStartDate] = useState(todayInZone());
  const [endDate, setEndDate] = useState('');
  const [probation, setProbation] = useState(String(PROBATION_MIN_DAYS));
  const [status, setStatus] = useState<Contract['status']>('active');
  const [busy, setBusy] = useState(false);
  const [seeded, setSeeded] = useState<string | null>(null);

  // Re-seed when the dialog opens on a different contract, so an
  // edit never inherits the previous one's values.
  const key = open ? (contract?.id ?? 'new') : null;
  if (key !== seeded) {
    setSeeded(key);
    setEmployeeId(contract?.employee_id ?? '');
    setType(contract?.type ?? 'fixed');
    setStartDate(contract?.start_date ?? todayInZone());
    setEndDate(contract?.end_date ?? '');
    setProbation(String(contract?.probation_days ?? PROBATION_MIN_DAYS));
    setStatus(contract?.status ?? 'active');
  }

  const end = normalizeEndDate(type, endDate || null);
  const probationDays = normalizeProbation(
    type,
    probation ? Number(probation) : null,
    startDate,
    end
  );
  const probationClamped =
    probationDays !== null &&
    probation &&
    Number(probation) !== probationDays;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();

    const check = validateContract({
      employeeId,
      type,
      startDate,
      endDate: end,
      probationDays,
      status,
    });
    if (!check.ok) {
      for (const problem of check.problems) {
        toast.error(te(PROBLEMS[problem] as never));
      }
      return;
    }

    setBusy(true);
    try {
      if (mode === 'demo') {
        if (contract) {
          demoUpdateContract(contract.id, {
            type,
            start_date: startDate,
            end_date: end,
            probation_days: probationDays,
            status,
          });
        } else {
          demoAddContract({
            employee_id: employeeId,
            type,
            start_date: startDate,
            end_date: end,
            probation_days: probationDays,
            status,
          });
        }
        refreshDemo();
      } else {
        const { saveContract } = await import('@/app/actions/contracts');
        await saveContract({
          id: contract?.id ?? null,
          employee_id: employeeId,
          type,
          start_date: startDate,
          end_date: end,
          probation_days: probationDays,
          status,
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

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? t('editContract') : t('addContract')}
      description={editing ? undefined : t('addHint')}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="contract-form" disabled={busy}>
            {editing ? t('save') : t('addContract')}
          </Button>
        </>
      }
    >
      <form id="contract-form" onSubmit={onSubmit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink">
            {t('employee')}
            <span aria-hidden className="ms-1 text-negative">
              *
            </span>
          </span>
          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="">{t('chooseEmployee')}</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.full_name}
              </option>
            ))}
          </select>
        </label>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-ink">
            {t('contractType')}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {(['fixed', 'indefinite'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setType(value)}
                aria-pressed={type === value}
                className={`inline-flex min-h-11 items-center justify-center rounded-xl px-3 py-2.5 text-xs font-bold transition-colors ${
                  type === value
                    ? 'bg-gradient-to-b from-brand-500 to-brand-600 text-on-primary'
                    : 'bg-raised text-ink hover:bg-line'
                }`}
              >
                {t(value)}
              </button>
            ))}
          </div>
          <p className="mt-2 text-13 leading-relaxed text-muted">
            {t(`typeDesc.${type}`)}
          </p>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink">
              {t('startDate')}
              <span aria-hidden className="ms-1 text-negative">
                *
              </span>
            </span>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink">
              {t('endDate')}
              {type === 'fixed' ? (
                <span aria-hidden className="ms-1 text-negative">
                  *
                </span>
              ) : null}
            </span>
            <Input
              type="date"
              value={type === 'indefinite' ? '' : endDate}
              disabled={type === 'indefinite'}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </label>
        </div>

        {type === 'fixed' ? (
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink">
              {t('probationDays')}
            </span>
            <Input
              type="number"
              min={PROBATION_MIN_DAYS}
              max={PROBATION_MAX_DAYS}
              value={probation}
              onChange={(e) => setProbation(e.target.value)}
              dir="ltr"
            />
            {probationClamped ? (
              <span className="mt-1 block text-13 font-semibold text-note-ink">
                {t('probationClamped', {
                  from: probation,
                  to: String(probationDays),
                })}
              </span>
            ) : null}
          </label>
        ) : null}

        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink">
            {t('status')}
          </span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as Contract['status'])}
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink focus:border-brand-500 focus:outline-none"
          >
            {(['active', 'expiring', 'expired', 'terminated'] as const).map(
              (s) => (
                <option key={s} value={s}>
                  {t(`statuses.${s}`)}
                </option>
              )
            )}
          </select>
        </label>
      </form>
    </Dialog>
  );
}