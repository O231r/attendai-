import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * Label + control + hint/error shell for form fields, so every
 * form spaces fields the same way and explains a validation
 * problem beside the field instead of only in a toast. An error
 * replaces the hint while present.
 */
export function FormField({
  label,
  htmlFor,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? (
        <p className="text-13 text-negative" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-13 text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
