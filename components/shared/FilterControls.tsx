'use client';

/**
 * Small building blocks for list filters.
 *
 * Every manager screen filters in the browser (the data is already
 * loaded), so the controls are deliberately plain: one search box,
 * native selects, and a shared count label. Keeping them here means
 * payroll, reports, attendance, leave, contracts and finance all look
 * and behave the same way.
 */
import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function FilterBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        'flex flex-wrap items-end gap-3 p-4 print:hidden',
        className
      )}
    >
      {children}
    </Card>
  );
}

export function FilterField({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  // A wrapping <label> includes the <select>'s option text in its
  // accessible name, which makes "Status" impossible to target
  // reliably. Set the control's own aria-label instead.
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<{ 'aria-label'?: string }>, {
        'aria-label': label,
      })
    : children;

  return (
    <label className={cn('block min-w-36', className)}>
      <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      {control}
    </label>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={cn('relative min-w-56 flex-1', className)}>
      <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="ps-10"
      />
    </div>
  );
}
