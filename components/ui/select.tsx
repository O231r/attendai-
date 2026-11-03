import { forwardRef, type SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn('field h-10 py-0 font-semibold text-ink', className)}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = 'Select';
