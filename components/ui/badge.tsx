import { cn } from '@/lib/utils';
import type { HTMLAttributes } from 'react';

type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'info';

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-raised text-muted',
  success: 'bg-pos-bg text-pos-ink',
  warning: 'bg-note-bg text-note-ink',
  danger: 'bg-neg-bg text-neg-ink',
  info: 'bg-brand-50 text-brand-700',
};

export function Badge({
  className,
  variant = 'default',
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 rounded-full px-2 text-xs font-bold leading-none whitespace-nowrap',
        variantClasses[variant],
        className
      )}
      {...props}
    />
  );
}
