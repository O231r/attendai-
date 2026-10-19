/**
 * Client-side image handling for avatars and company logos.
 *
 * Everything is downscaled to a square before it is stored or
 * uploaded: a phone photo is 3–5 MB, which would blow past the
 * localStorage quota in Demo Mode and make a pointless upload in
 * Live Mode. Returns a data URL so the demo store can keep the
 * image without any file system.
 */

export const AVATAR_SIZE = 256;
export const LOGO_SIZE = 512;

/** Anything larger than this is rejected before decoding. */
const MAX_INPUT_BYTES = 12 * 1024 * 1024;

export class ImageError extends Error {}

export async function fileToSquareDataUrl(
  file: File,
  size: number,
  quality = 0.85
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new ImageError('unsupported_file_type');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new ImageError('file_too_large');
  }

  const bitmap = await loadImage(file);

  // Centre-crop to a square, then scale.
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageError('canvas_unavailable');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    bitmap as CanvasImageSource,
    sx,
    sy,
    side,
    side,
    0,
    0,
    size,
    size
  );

  const url = canvas.toDataURL('image/jpeg', quality);
  if ('close' in bitmap && typeof bitmap.close === 'function') {
    (bitmap as ImageBitmap).close();
  }
  return url;
}

async function loadImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // fall through to the <img> path (Safari <15, SVG uploads)
    }
  }
  return await loadViaImgElement(file);
}

function loadViaImgElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageError('decode_failed'));
    };
    img.src = url;
  });
}

/**
 * First letter(s) of a name, for the avatar fallback.
 *
 * Punctuation is dropped first: without that, a display name like
 * "You (Owner)" renders as "Y(" — the paren is a word separator, not
 * a letter. Unicode-aware so Arabic and accented names work.
 */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  if (!parts.length) return '?';
  return parts.map((p) => [...p][0] ?? '').join('');
}

/**
 * Deterministic gradient so each person keeps a stable colour.
 *
 * The strings must be LITERAL class names — Tailwind scans source
 * text, so `from-indigo-${n}` would never exist in the CSS.
 */
const GRADIENTS = [
  'from-indigo-500 to-cyan-400',
  'from-violet-500 to-fuchsia-400',
  'from-emerald-500 to-teal-400',
  'from-amber-500 to-orange-400',
  'from-rose-500 to-pink-400',
  'from-sky-500 to-indigo-400',
  'from-teal-500 to-emerald-400',
  'from-fuchsia-500 to-violet-400',
];

export function avatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % GRADIENTS.length;
  }
  return GRADIENTS[Math.abs(hash)];
}