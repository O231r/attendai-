'use client';

/**
 * Contracts list with add/edit (FR-8.1, FR-8.3).
 *
 * "Expiring" is derived from the dates rather than trusted from
 * the stored status, so a contract that quietly lapsed still shows
 * up as expired instead of sitting there as "active" forever
 * because nothing ran a nightly job.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { FileText, Pencil, Plus, SearchX, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/EmptyState';
import { Avatar } from '@/components/shared/Avatar';
import {
  FilterBar,
  FilterField,
  SearchField,
} from '@/components/shared/FilterControls';
import { ContractFormDialog } from '@/components/contracts/ContractFormDialog';
import { ContractExtractDialog } from '@/components/contracts/ContractExtractDialog';
import { useDemo } from '@/lib/demo/context';
import { aiFeatureEnabled } from '@/lib/ai/rules';
import { derivedStatus, probationEndDate } from '@/lib/contracts/rules';
import { formatDate, todayInZone } from '@/lib/dates';
import type {
  AiSettingRow,
  Contract,
  Employee,
} from '@/lib/supabase/types';

const STATUS_VARIANT: Record<string, 'success' | 'warning' | 'danger' | 'default'> =
  {
    active: 'success',
    expiring: 'warning',
    expired: 'danger',
    terminated: 'default',
  };

export function ContractsView({
  mode,
  serverContracts,
  locale,
  serverEmployees = [],
  serverAiSettings = [],
  serverViewerRole = 'employee',
}: {
  mode: 'demo' | 'live';
  serverContracts: Contract[];
  locale: string;
  serverEmployees?: Employee[];
  /** Live Mode gets the feature switches from the page; Local Mode
   *  reads them from the browser store. */
  serverAiSettings?: AiSettingRow[];
  serverViewerRole?: string;
}) {
  const t = useTranslations('contracts');
  const tc = useTranslations('common');
  const { demo } = useDemo();
  const [adding, setAdding] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'expiring' | 'expired' | 'terminated'
  >('all');
  const [sort, setSort] = useState<'name' | 'endSoon' | 'endLate'>('name');

  const contracts = mode === 'demo' && demo ? demo.contracts : serverContracts;
  const employees = mode === 'demo' && demo ? demo.employees : serverEmployees;
  const aiSettings =
    mode === 'demo' && demo ? demo.ai_settings : serverAiSettings;
  // Spec F4: salary is hr_admin only, and in this app the company
  // `owner` plays that role. Anyone else never has the field read.
  const salaryVisible =
    mode === 'demo' && demo ? demo.profile.role === 'owner' : serverViewerRole === 'owner';

  const empById = new Map(employees.map((e) => [e.id, e]));
  const today = todayInZone();
  const editing = contracts.find((c) => c.id === editingId) ?? null;

  const search = query.trim().toLowerCase();
  const visible = contracts
    .map((contract) => ({
      contract,
      employee: empById.get(contract.employee_id),
      status: derivedStatus(contract, today),
    }))
    .filter(({ contract, employee, status }) => {
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!search) return true;
      return [
        employee?.full_name,
        employee?.department,
        t(contract.type),
      ].some((value) => (value ?? '').toLowerCase().includes(search));
    })
    .sort((a, b) => {
      if (sort === 'endSoon') {
        return (a.contract.end_date ?? '9999-12-31').localeCompare(
          b.contract.end_date ?? '9999-12-31'
        );
      }
      if (sort === 'endLate') {
        return (b.contract.end_date ?? '0000-01-01').localeCompare(
          a.contract.end_date ?? '0000-01-01'
        );
      }
      return (a.employee?.full_name ?? '').localeCompare(
        b.employee?.full_name ?? ''
      );
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900">
          {t('title')}
        </h1>
        <div className="flex items-center gap-3">
          <p className="text-xs font-bold text-slate-500">
            {tc('showing', { shown: visible.length, total: contracts.length })}
          </p>
          {aiFeatureEnabled(aiSettings, 'F4') ? (
            <Button variant="ghost" onClick={() => setExtracting(true)}>
              <Sparkles className="h-4 w-4" />
              {t('extract.title')}
            </Button>
          ) : null}
          <Button onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" />
            {t('addContract')}
          </Button>
        </div>
      </div>

      <FilterBar>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={tc('searchEmployees')}
        />
        <FilterField label={t('status')}>
          <Select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as
                  | 'all'
                  | 'active'
                  | 'expiring'
                  | 'expired'
                  | 'terminated'
              )
            }
          >
            <option value="all">{tc('allStatuses')}</option>
            <option value="active">{t('statuses.active')}</option>
            <option value="expiring">{t('statuses.expiring')}</option>
            <option value="expired">{t('statuses.expired')}</option>
            <option value="terminated">{t('statuses.terminated')}</option>
          </Select>
        </FilterField>
        <FilterField label={tc('sortBy')}>
          <Select
            value={sort}
            onChange={(e) =>
              setSort(e.target.value as 'name' | 'endSoon' | 'endLate')
            }
          >
            <option value="name">{tc('sortNameAsc')}</option>
            <option value="endSoon">{tc('sortEndSoonest')}</option>
            <option value="endLate">{tc('sortEndLatest')}</option>
          </Select>
        </FilterField>
      </FilterBar>

      {contracts.length === 0 ? (
        <EmptyState icon={FileText} title={t('noContracts')} />
      ) : visible.length === 0 ? (
        <EmptyState icon={SearchX} title={tc('noMatches')} />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-slate-100">
            {visible.map(({ contract: c, employee, status }) => {
              const probationEnd = probationEndDate(c);
              const probationLeft =
                probationEnd === null
                  ? null
                  : Math.round(
                      (Date.parse(`${probationEnd}T00:00:00Z`) -
                        Date.parse(`${today}T00:00:00Z`)) /
                        86_400_000
                    );

              return (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      src={employee?.avatar_url ?? null}
                      name={employee?.full_name ?? ''}
                      id={c.employee_id}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-800">
                        {employee?.full_name ??
                          c.employee_id.slice(0, 8) + '…'}
                      </p>
                      <p className="truncate text-[11px] font-semibold text-slate-500">
                        {t(c.type)} · {t('startDate')}:{' '}
                        {formatDate(c.start_date, locale)}
                        {c.end_date
                          ? ` · ${t('endDate')}: ${formatDate(c.end_date, locale)}`
                          : ''}
                      </p>
                      {probationLeft !== null && probationLeft >= 0 ? (
                        <p className="truncate text-[11px] font-semibold text-slate-500">
                          {t('probationEnds', {
                            date: formatDate(probationEnd, locale),
                            days: probationLeft,
                          })}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant={STATUS_VARIANT[status] ?? 'default'}>
                      {t(`statuses.${status}`)}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => setEditingId(c.id)}
                      aria-label={t('editContract')}
                      title={t('editContract')}
                      className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <ContractFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        mode={mode}
        contract={null}
        employees={employees}
      />

      <ContractExtractDialog
        open={extracting}
        onClose={() => setExtracting(false)}
        mode={mode}
        employees={employees}
        aiSettings={aiSettings}
        locale={locale}
        salaryVisible={salaryVisible}
      />

      {editing ? (
        <ContractFormDialog
          open
          onClose={() => setEditingId(null)}
          mode={mode}
          contract={editing}
          employees={employees}
        />
      ) : null}
    </div>
  );
}