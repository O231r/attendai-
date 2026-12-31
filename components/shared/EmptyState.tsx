import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        'flex flex-col items-center justify-center gap-2.5 px-5 py-10 text-center',
        className
      )}
    >
      <span className="flex h-10 w-10 animate-[float-soft_3s_ease-in-out_infinite_alternate] items-center justify-center rounded-xl bg-raised text-muted">
        <Icon className="h-5 w-5" />
      </span>
      <p className="text-sm font-bold text-ink">{title}</p>
      {hint ? <p className="max-w-xs text-13 text-muted">{hint}</p> : null}
      {action}
    </Card>
  );
}
