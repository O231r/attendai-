import { forwardRef, type SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn('input-glass h-11 py-0 font-bold text-slate-700', className)}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = 'Select';
