'use client';

/**
 * Accessible modal dialog.
 *
 * Hand-rolled rather than pulled in as a dependency: the app needs
 * exactly one pattern — a centred card over a scrim — and every
 * extra abstraction here is a place for the focus trap and the
 * Escape key to go wrong.
 *
 * Closes on Escape and on a scrim click, but NOT on a click that
 * started inside the card (otherwise selecting text in a form and
 * releasing the mouse over the scrim would discard the input).
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const t = useTranslations('common');
  const cardRef = useRef<HTMLDivElement>(null);
  const downOnCard = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    // Stop the page behind from scrolling under the card.
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="animate-[scrim-in_0.18s_ease-out] fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      onMouseDown={(e) => {
        downOnCard.current =
          cardRef.current?.contains(e.target as Node) ?? false;
      }}
      onMouseUp={(e) => {
        if (
          !downOnCard.current &&
          !cardRef.current?.contains(e.target as Node)
        ) {
          onClose();
        }
        downOnCard.current = false;
      }}
      role="presentation"
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'animate-[dialog-in_0.2s_ease-out] flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-surface shadow-xl sm:rounded-3xl',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'
        )}
      >
        <header className="flex items-start justify-between gap-3 border-b border-rule px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-ink">
              {title}
            </h2>
            {description ? (
              <p className="mt-0.5 text-13 text-muted">{description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="group inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink"
          >
            <X className="h-4 w-4 transition-transform duration-300 group-hover:rotate-90" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {children}
        </div>

        {footer ? (
          <footer className="flex items-center justify-end gap-2 border-t border-rule bg-raised px-5 py-3">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>
  );
}