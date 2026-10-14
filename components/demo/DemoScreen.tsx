'use client';

/**
 * Demo screen gate.
 *
 * The Demo store lives in localStorage, so it only exists in
 * the browser. A Server Component that renders demo data would
 * throw DEMO_NOT_ACTIVE (and any client render of the store
 * before mount would mismatch the server HTML). So demo pages
 * render <DemoScreen>, which shows the skeleton on the server
 * and during the first client render, then swaps in the real
 * screen once the store is available.
 */
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { useDemo } from '@/lib/demo/context';

export function DemoSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-5" aria-busy="true" data-testid="demo-skeleton">
      <div className="h-8 w-56 animate-pulse rounded-xl bg-slate-100" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-24 animate-pulse rounded-3xl bg-slate-100"
          />
        ))}
      </div>
      <Card className="p-0">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="h-14 animate-pulse border-b border-slate-100 last:border-0"
          />
        ))}
      </Card>
    </div>
  );
}

export function DemoScreen({
  children,
  rows,
}: {
  children: ReactNode;
  rows?: number;
}) {
  const { demo, mounted } = useDemo();
  if (!mounted || !demo) return <DemoSkeleton rows={rows} />;
  return <>{children}</>;
}