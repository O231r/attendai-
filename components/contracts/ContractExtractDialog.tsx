'use client';

/**
 * F4 — extract contract terms, then review before anything is saved
 * (AI Features Spec F4).
 *
 * The spec's trigger is "HR uploads a contract". This screen reads the
 * text of that contract — pasted or from a .txt file — because Local
 * Mode has no OCR engine, and a scanned PDF has to be typed in by a
 * person. That is stated on screen instead of pretending the file was
 * read.
 *
 * Nothing is written here until HR presses Confirm, and the values on
 * show are editable: the extraction is a draft, not a decision
 * (§0.1.1). Each filled field shows the sentence it came from and, when
 * the reading was weak, the field is marked for review.
 */
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Sparkles } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  PROBATION_MAX_DAYS,
  PROBATION_MIN_DAYS,
  normalizeEndDate,
  normalizeProbation,
  validateContract,
  type ContractProblem,
} from '@/lib/contracts/rules';
import { aiFeatureEnabled, thresholdsFor } from '@/lib/ai/rules';
import {
  generateContractExtraction,
  lowConfidenceFields,
  toContractDraft,
  type ContractExtractField,
  type ContractExtraction,
  type ContractExtractionNote,
} from '@/lib/ai/contract-extraction';
import { useDemo } from '@/lib/demo/context';
import { demoAddContract, demoLogAiAudit } from '@/lib/demo/store';
import { demoId } from '@/lib/demo/seed';
import { todayInZone } from '@/lib/dates';
import type { AiSettingRow, Employee } from '@/lib/supabase/types';

/** What the review screen keeps editable. */
interface Draft {
  type: 'fixed' | 'indefinite';
  startDate: string;
  endDate: string;
  probationDays: string;
  noticeDays: string;
  hoursPerWeek: string;
  salary: string;
  currency: string;
  renewal: string;
  termination: string;
}

const EMPTY_DRAFT: Draft = {
  type: 'fixed',
  startDate: '',
  endDate: '',
  probationDays: '',
  noticeDays: '',
  hoursPerWeek: '',
  salary: '',
  currency: '',
  renewal: '',
  termination: '',
};

const RENDERABLE_NOTES: ContractExtractionNote[] = [
  'provider_fallback',
  'values_rejected',
  'no_text',
];

function draftFrom(extraction: ContractExtraction, salaryVisible: boolean): Draft {
  const base = toContractDraft(extraction);
  const { values } = extraction;
  return {
    type: base.type,
    startDate: base.startDate,
    endDate: base.endDate ?? '',
    probationDays:
      base.probationDays === null ? '' : String(base.probationDays),
    noticeDays:
      values.notice_period_days === null ? '' : String(values.notice_period_days),
    hoursPerWeek:
      values.working_hours_per_week === null
        ? ''
        : String(values.working_hours_per_week),
    salary:
      salaryVisible && values.salary_amount !== null
        ? String(values.salary_amount)
        : '',
    currency: salaryVisible ? (values.salary_currency ?? '') : '',
    renewal: values.renewal_terms ?? '',
    termination: values.termination_clauses_summary ?? '',
  };
}

const PROBLEMS: Record<ContractProblem, string> = {
  employee_required: 'employee_required',
  start_date_required: 'start_date_required',
  end_date_required: 'end_date_required',
  end_before_start: 'end_before_start',
  probation_out_of_range: 'probation_out_of_range',
  indefinite_has_end: 'indefinite_has_end',
  probation_exceeds_contract: 'probation_exceeds_contract',
};

export function ContractExtractDialog({
  open,
  onClose,
  mode,
  employees,
  aiSettings,
  locale,
  salaryVisible,
}: {
  open: boolean;
  onClose: () => void;
  mode: 'demo' | 'live';
  employees: Employee[];
  aiSettings: AiSettingRow[];
  locale: string;
  /** Spec F4: salary is hr_admin only, so for anyone else the field is
   *  never read and never shown — not merely hidden. */
  salaryVisible: boolean;
}) {
  const t = useTranslations('contracts');
  const te = useTranslations('errors');
  const { demo, refreshDemo } = useDemo();

  const [employeeId, setEmployeeId] = useState('');
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [quotes, setQuotes] = useState<Partial<Record<ContractExtractField, string>>>({});
  const [lowConfidence, setLowConfidence] = useState<ContractExtractField[]>([]);
  const [source, setSource] = useState<'ai' | 'rules' | null>(null);
  const [model, setModel] = useState('rules');
  const [note, setNote] = useState<ContractExtractionNote>(null);
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);

  const enabled = aiFeatureEnabled(aiSettings, 'F4');
  const thresholds = thresholdsFor(aiSettings, 'F4');

  function reset(): void {
    setReviewing(false);
    setBusy(false);
    setLowConfidence([]);
    setQuotes({});
    setSource(null);
    setNote(null);
    setDraft(EMPTY_DRAFT);
  }

  function close(): void {
    reset();
    onClose();
  }

  function show(field: ContractExtractField): string | undefined {
    return quotes[field];
  }

  function weak(field: ContractExtractField): boolean {
    return lowConfidence.includes(field);
  }

  async function extract(): Promise<void> {
    if (!employeeId) {
      toast.error(te('employee_required'));
      return;
    }
    if (text.trim().length < 40) {
      toast.error(t('extract.needText'));
      return;
    }
    setBusy(true);
    try {
      const language: 'ar' | 'en' = locale === 'ar' ? 'ar' : 'en';
      if (mode === 'demo' && demo) {
        const result = await generateContractExtraction(text, {
          id: demoId(),
          companyId: demo.company.id,
          userId: demo.profile.id,
          role: demo.role,
          language,
          includeSalary: salaryVisible,
          thresholds,
        });
        // §0.1.5: Local Mode logs the call it just made, in this browser.
        demoLogAiAudit(result.audit);
        refreshDemo();
        apply(result.extraction, result.source, result.model, result.note);
      } else {
        const action = await import('@/app/actions/ai');
        const result = await action.contractExtractionAction({
          documentText: text,
          language,
        });
        apply(
          result.extraction,
          result.source,
          result.model,
          result.note,
          result.lowConfidence
        );
      }
    } catch (err) {
      toast.error(te(((err as Error).message || 'unexpected') as never));
    } finally {
      setBusy(false);
    }
  }

  function apply(
    extraction: ContractExtraction | null,
    from: 'ai' | 'rules' | null,
    usedModel: string,
    why: ContractExtractionNote,
    weakFields?: ContractExtractField[]
  ): void {
    if (!extraction) {
      setNote(why ?? 'no_text');
      return;
    }
    setDraft(draftFrom(extraction, salaryVisible));
    setQuotes(extraction.quotes);
    setSource(from);
    setModel(usedModel);
    setNote(why);
    setLowConfidence(
      weakFields ?? lowConfidenceFields(extraction, thresholds)
    );
    setReviewing(true);
  }

  async function confirm(): Promise<void> {
    const startDate = draft.startDate || todayInZone();
    const end = normalizeEndDate(draft.type, draft.endDate || null);
    const probationDays = normalizeProbation(
      draft.type,
      draft.probationDays ? Number(draft.probationDays) : null,
      startDate,
      end
    );
    const status = 'active' as const;

    const check = validateContract({
      employeeId,
      type: draft.type,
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
        demoAddContract({
          employee_id: employeeId,
          type: draft.type,
          start_date: startDate,
          end_date: end,
          probation_days: probationDays,
          status,
        });
        refreshDemo();
      } else {
        const { saveContract } = await import('@/app/actions/contracts');
        await saveContract({
          id: null,
          employee_id: employeeId,
          type: draft.type,
          start_date: startDate,
          end_date: end,
          probation_days: probationDays,
          status,
        });
      }
      toast.success(t('added'));
      close();
    } catch (err) {
      toast.error(te(((err as Error).message || 'unexpected') as never));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('extract.title')}
      description={reviewing ? t('extract.reviewing') : t('extract.addHint')}
      footer={
        reviewing ? (
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setReviewing(false)}
            >
              {t('extract.back')}
            </Button>
            <Button type="button" onClick={() => void confirm()} disabled={busy}>
              {t('extract.confirm')}
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="ghost" onClick={close}>
              {t('cancel')}
            </Button>
            <Button
              type="button"
              onClick={() => void extract()}
              disabled={busy || !enabled}
            >
              <Sparkles className="h-4 w-4" />
              {busy ? t('extract.reading') : t('extract.run')}
            </Button>
          </>
        )
      }
    >
      {!enabled ? (
        <p className="text-sm font-semibold text-slate-500">
          {t('extract.disabled')}
        </p>
      ) : reviewing ? (
        <div className="space-y-4" id="contract-extract-review">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={source === 'ai' ? 'info' : 'default'}>
              {source === 'ai' ? model : t('extract.localBadge')}
            </Badge>
            {lowConfidence.length > 0 ? (
              <Badge variant="warning">
                {t('extract.needsReview', { count: lowConfidence.length })}
              </Badge>
            ) : null}
            {note && RENDERABLE_NOTES.includes(note) ? (
              <span className="text-[11px] font-semibold text-slate-500">
                {t(`extract.notes.${note}`)}
              </span>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t('contractType')}
              quote={show('contract_type')}
              weak={weak('contract_type')}
            >
              <select
                value={draft.type}
                onChange={(e) =>
                  setDraft({ ...draft, type: e.target.value as Draft['type'] })
                }
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 focus:border-brand-500 focus:outline-none"
              >
                <option value="fixed">{t('fixed')}</option>
                <option value="indefinite">{t('indefinite')}</option>
              </select>
            </Field>

            <Field
              label={t('startDate')}
              quote={show('start_date')}
              weak={weak('start_date')}
            >
              <Input
                type="date"
                value={draft.startDate}
                onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
              />
            </Field>

            <Field
              label={t('endDate')}
              quote={show('end_date')}
              weak={weak('end_date')}
              hidden={draft.type === 'indefinite'}
            >
              <Input
                type="date"
                value={draft.endDate}
                disabled={draft.type === 'indefinite'}
                onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
              />
            </Field>

            <Field
              label={t('probationDays')}
              quote={show('probation_end_date')}
              weak={weak('probation_end_date')}
            >
              <Input
                type="number"
                min={PROBATION_MIN_DAYS}
                max={PROBATION_MAX_DAYS}
                value={draft.probationDays}
                onChange={(e) => setDraft({ ...draft, probationDays: e.target.value })}
                dir="ltr"
              />
            </Field>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500">
            {t('extract.extraTermsNote')}
          </p>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label={t('extract.fields.notice_period_days')}
              quote={show('notice_period_days')}
              weak={weak('notice_period_days')}
            >
              <Input
                type="number"
                value={draft.noticeDays}
                onChange={(e) => setDraft({ ...draft, noticeDays: e.target.value })}
                dir="ltr"
              />
            </Field>
            <Field
              label={t('extract.fields.working_hours_per_week')}
              quote={show('working_hours_per_week')}
              weak={weak('working_hours_per_week')}
            >
              <Input
                type="number"
                value={draft.hoursPerWeek}
                onChange={(e) => setDraft({ ...draft, hoursPerWeek: e.target.value })}
                dir="ltr"
              />
            </Field>
            {salaryVisible ? (
              <Field
                label={t('extract.fields.salary_amount')}
                quote={show('salary_amount')}
                weak={weak('salary_amount')}
              >
                <Input
                  type="number"
                  value={draft.salary}
                  onChange={(e) => setDraft({ ...draft, salary: e.target.value })}
                  dir="ltr"
                />
              </Field>
            ) : null}
          </div>

          <Field
            label={t('extract.fields.renewal_terms')}
            quote={show('renewal_terms')}
            weak={weak('renewal_terms')}
          >
            <textarea
              rows={2}
              value={draft.renewal}
              onChange={(e) => setDraft({ ...draft, renewal: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-700 focus:border-brand-500 focus:outline-none"
            />
          </Field>

          <Field
            label={t('extract.fields.termination_clauses_summary')}
            quote={show('termination_clauses_summary')}
            weak={weak('termination_clauses_summary')}
          >
            <textarea
              rows={2}
              value={draft.termination}
              onChange={(e) => setDraft({ ...draft, termination: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-700 focus:border-brand-500 focus:outline-none"
            />
          </Field>
        </div>
      ) : (
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">
              {t('employee')}
              <span aria-hidden className="ms-1 text-red-500">
                *
              </span>
            </span>
            <select
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 focus:border-brand-500 focus:outline-none"
            >
              <option value="">{t('chooseEmployee')}</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">
              {t('extract.document')}
            </span>
            <textarea
              id="contract-document"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('extract.documentPlaceholder')}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700 focus:border-brand-500 focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <input
              id="contract-file"
              type="file"
              accept=".txt,text/plain"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setText((await file.text()).slice(0, 20000));
              }}
            />
            <label htmlFor="contract-file">
              <span className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-slate-100 px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-200">
                {t('extract.fileButton')}
              </span>
            </label>
            {text.length > 0 ? (
              <span className="text-[11px] font-semibold text-slate-500">
                {t('extract.chars', { count: text.length })}
              </span>
            ) : null}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500">
            {t('extract.scanHint')}
          </p>
          {note === 'no_text' ? (
            <p className="text-xs font-bold text-amber-600">
              {t('extract.notes.no_text')}
            </p>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}

function Field({
  label,
  quote,
  weak,
  hidden,
  children,
}: {
  label: string;
  quote?: string;
  weak: boolean;
  hidden?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('contracts');
  if (hidden) return null;
  return (
    <label className="block">
      <span className="mb-1.5 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700">
        {label}
        {weak ? <Badge variant="warning">{t('extract.check')}</Badge> : null}
      </span>
      {children}
      {quote ? (
        <span className="mt-1 block text-[11px] leading-relaxed text-slate-500">
          {t('extract.fromDocument')}:{' '}
          <span className="font-semibold text-slate-600">{quote}</span>
        </span>
      ) : null}
    </label>
  );
}
