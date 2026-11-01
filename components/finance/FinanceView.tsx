'use client';

/**
 * Finance: bills (add / pay) + monthly cash-out
 * summary (FR-9.3). Every button calls a defined
 * handler — server action in Live Mode, local
 * store in Demo Mode (Section 6).
 */
import { useState, type FormEvent } from 'react';
import { useRouter } from '@/lib/navigation';
import { useLocale } from 'next-intl';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  Landmark,
  Plus,
  Receipt,
  SearchX,
  Wallet,
} from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/EmptyState';
import {
  FilterBar,
  FilterField,
  SearchField,
} from '@/components/shared/FilterControls';
import { addBill, payBill } from '@/app/actions/bills';
import { useDemo } from '@/lib/demo/context';
import { demoAddBill, demoPayBill } from '@/lib/demo/store';
import {
  formatCurrency,
  formatDate,
} from '@/lib/dates';
import type { Bill } from '@/lib/supabase/types';

const STATUS_VARIANT: Record<string, 'warning' | 'success' | 'danger' | 'default'> = {
  unpaid: 'warning',
  paid: 'success',
  overdue: 'danger',
};

export function FinanceView({
  mode,
  bills,
  locale,
}: {
  mode: 'demo' | 'live';
  bills: Bill[];
  locale: string;
}) {
  const t = useTranslations('finance');
  const tc = useTranslations('common');
  const router = useRouter();
  const localeCode = useLocale();
  const { refreshDemo } = useDemo();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyPayId, setBusyPayId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'unpaid' | 'paid' | 'overdue'
  >('all');
  const [sort, setSort] = useState<'dueSoon' | 'amountHigh' | 'amountLow'>(
    'dueSoon'
  );

  void localeCode;

  const unpaidTotal = bills
    .filter((b) => b.status !== 'paid')
    .reduce((sum, b) => sum + Number(b.amount), 0);
  const overdueTotal = bills
    .filter((b) => b.status === 'overdue')
    .reduce((sum, b) => sum + Number(b.amount), 0);

  // Monthly cash-out = bills due this month (FR-9.3)
  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthlyTotal = bills
    .filter((b) => (b.due_date ?? '').startsWith(monthStart))
    .reduce((sum, b) => sum + Number(b.amount), 0);

  const search = query.trim().toLowerCase();
  const visibleBills = bills
    .filter((bill) => {
      const status = bill.status ?? 'unpaid';
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!search) return true;
      return [bill.title, bill.category].some((value) =>
        (value ?? '').toLowerCase().includes(search)
      );
    })
    .sort((a, b) => {
      if (sort === 'amountHigh') return Number(b.amount) - Number(a.amount);
      if (sort === 'amountLow') return Number(a.amount) - Number(b.amount);
      return (a.due_date ?? '9999-12-31').localeCompare(
        b.due_date ?? '9999-12-31'
      );
    });

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const amountNum = Number(amount);
    if (!title.trim() || !(amountNum > 0)) {
      toast.error(t('billTitle'));
      return;
    }
    setBusy(true);
    try {
      if (mode === 'demo') {
        demoAddBill({
          title: title.trim(),
          category: category.trim() || null,
          amount: amountNum,
          due_date: dueDate || null,
        });
        refreshDemo();
      } else {
        await addBill({
          title: title.trim(),
          category: category.trim() || null,
          amount: amountNum,
          due_date: dueDate || null,
        });
        router.refresh();
      }
      toast.success(t('added'));
      setTitle('');
      setCategory('');
      setAmount('');
      setDueDate('');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handlePay(id: string) {
    setBusyPayId(id);
    try {
      if (mode === 'demo') {
        demoPayBill(id);
        refreshDemo();
      } else {
        await payBill(id);
        router.refresh();
      }
      toast.success(t('paidToast'));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyPayId(null);
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-slate-900">
        {t('title')}
      </h1>

      {/* Summary tiles */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-400 text-white shadow-lg">
              <Wallet className="h-5 w-5" />
            </span>
            <div>
              <p className="text-2xl font-extrabold text-slate-900">
                {formatCurrency(unpaidTotal, locale)}
              </p>
              <p className="text-xs font-bold text-slate-500">
                {t('totalUnpaid')}
              </p>
            </div>
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500 to-rose-400 text-white shadow-lg">
              <Receipt className="h-5 w-5" />
            </span>
            <div>
              <p className="text-2xl font-extrabold text-slate-900">
                {formatCurrency(overdueTotal, locale)}
              </p>
              <p className="text-xs font-bold text-slate-500">
                {t('totalOverdue')}
              </p>
            </div>
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-600 to-cyan-500 text-white shadow-lg">
              <Landmark className="h-5 w-5" />
            </span>
            <div>
              <p className="text-2xl font-extrabold text-slate-900">
                {formatCurrency(monthlyTotal, locale)}
              </p>
              <p className="text-xs font-bold text-slate-500">
                {t('monthlyCashOut')}
              </p>
            </div>
          </div>
        </Card>
      </div>

      {/* Add bill */}
      <Card className="p-6">
        <CardHeader className="p-0 pb-4">
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-brand-500" />
            {t('addBill')}
          </CardTitle>
        </CardHeader>
        <form onSubmit={handleAdd} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="billTitle">{t('billTitle')}</Label>
              <Input
                id="billTitle"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Office rent"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="billCategory">
                {t('category')}
              </Label>
              <Input
                id="billCategory"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Facilities"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="billAmount">{t('amount')}</Label>
              <Input
                id="billAmount"
                type="number"
                min="0"
                step="0.01"
                dir="ltr"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="12000"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="billDue">{t('dueDate')}</Label>
              <Input
                id="billDue"
                type="date"
                dir="ltr"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>
          <Button type="submit" disabled={busy}>
            <Plus className="h-4 w-4" />
            {busy ? '…' : t('addBill')}
          </Button>
        </form>
      </Card>

      {bills.length > 0 ? (
        <FilterBar>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={t('searchBills')}
          />
          <FilterField label={t('status')}>
            <Select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as 'all' | 'unpaid' | 'paid' | 'overdue'
                )
              }
            >
              <option value="all">{tc('allStatuses')}</option>
              <option value="unpaid">{t('unpaid')}</option>
              <option value="paid">{t('paid')}</option>
              <option value="overdue">{t('overdue')}</option>
            </Select>
          </FilterField>
          <FilterField label={tc('sortBy')}>
            <Select
              value={sort}
              onChange={(e) =>
                setSort(
                  e.target.value as 'dueSoon' | 'amountHigh' | 'amountLow'
                )
              }
            >
              <option value="dueSoon">{tc('sortDueSoonest')}</option>
              <option value="amountHigh">{tc('sortAmountHigh')}</option>
              <option value="amountLow">{tc('sortAmountLow')}</option>
            </Select>
          </FilterField>
          <p className="ms-auto pb-2 text-[11px] font-semibold text-slate-500">
            {tc('showing', {
              shown: visibleBills.length,
              total: bills.length,
            })}
          </p>
        </FilterBar>
      ) : null}

      {/* Bills list */}
      {bills.length === 0 ? (
        <EmptyState icon={Receipt} title={t('noBills')} />
      ) : visibleBills.length === 0 ? (
        <EmptyState icon={SearchX} title={tc('noMatches')} />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-slate-100">
            {visibleBills.map((bill) => (
              <li
                key={bill.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    {bill.title}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-500">
                    {bill.category ?? '—'}
                    {bill.due_date
                      ? ` · ${t('dueDate')}: ${formatDate(bill.due_date, locale)}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-slate-900">
                    {formatCurrency(Number(bill.amount), locale)}
                  </span>
                  <Badge
                    variant={
                      STATUS_VARIANT[bill.status ?? 'unpaid'] ??
                      'default'
                    }
                  >
                    {t(bill.status ?? 'unpaid')}
                  </Badge>
                  {bill.status !== 'paid' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyPayId === bill.id}
                      onClick={() => void handlePay(bill.id)}
                    >
                      {busyPayId === bill.id ? '…' : t('pay')}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
