'use client';

import Image from 'next/image';
import { cn } from '@/lib/utils';
import { avatarGradient, initials } from '@/lib/images';

/**
 * Avatar with an initials fallback.
 *
 * Accepts both a remote URL (Live Mode, Supabase Storage) and a
 * data URL (Demo Mode) — next/image does not optimise data URLs,
 * so those are rendered with a plain <img>.
 */
export function Avatar({
  src,
  name,
  id,
  size = 'md',
  shape = 'circle',
  className,
}: {
  src?: string | null;
  name?: string | null;
  /** Stable per-person key so the fallback colour never flickers. */
  id?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'square';
  className?: string;
}) {
  const sizes = {
    xs: 'h-7 w-7 text-[10px]',
    sm: 'h-9 w-9 text-xs',
    md: 'h-11 w-11 text-sm',
    lg: 'h-16 w-16 text-lg',
    xl: 'h-24 w-24 text-2xl',
  };
  const px = { xs: 28, sm: 36, md: 44, lg: 64, xl: 96 };
  const radius = shape === 'circle' ? 'rounded-full' : 'rounded-2xl';
  // Logos are rarely square artwork — show them whole.
  const fit = shape === 'circle' ? 'object-cover' : 'object-contain p-1.5';

  const label = initials(name);
  const gradient = avatarGradient(id ?? name ?? 'a');

  if (src) {
    const isDataUrl = src.startsWith('data:');
    return (
      <span
        className={cn(
          'relative block shrink-0 overflow-hidden bg-slate-100 ring-1 ring-slate-200/70',
          radius,
          sizes[size],
          className
        )}
      >
        {isDataUrl ? (
          // A plain <img> on purpose: next/image cannot optimise
          // data URLs (Demo Mode keeps the image inline).
          <img
            src={src}
            alt={name ?? ''}
            data-avatar=""
            className={cn('h-full w-full', fit)}
          />
        ) : (
          <Image
            src={src}
            alt={name ?? ''}
            data-avatar=""
            width={px[size]}
            height={px[size]}
            className={cn('h-full w-full', fit)}
            unoptimized
          />
        )}
      </span>
    );
  }

  return (
    <span
      aria-hidden
      className={cn(
        // `uppercase` is a CSS decision on purpose: uppercasing in
        // JS would corrupt Arabic, which has no letter case.
        'flex shrink-0 items-center justify-center font-extrabold uppercase text-white',
        gradient,
        radius,
        sizes[size],
        className
      )}
    >
      {label}
    </span>
  );
}