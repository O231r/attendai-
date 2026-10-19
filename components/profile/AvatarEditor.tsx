'use client';

/**
 * Profile picture / company logo editor (FR-7.2).
 *
 * Picks a file, downscales it in the browser, then:
 *   Demo Mode → writes into the local demo store
 *   Live Mode → uploads through a server action (Supabase Storage)
 *
 * The file input is a real <input type="file">, so the OS picker
 * and drag/drop work normally; it is visually hidden behind the
 * styled trigger rather than replaced by a div.
 */
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Camera, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/shared/Avatar';
import { ImageError, fileToSquareDataUrl, LOGO_SIZE, AVATAR_SIZE } from '@/lib/images';
import { useDemo } from '@/lib/demo/context';
import {
  demoSetAvatar,
  demoSetCompanyLogo,
} from '@/lib/demo/store';
import { uploadAvatar, uploadCompanyLogo } from '@/app/actions/media';

export function AvatarEditor({
  mode,
  kind,
  src,
  name,
  companyId,
  onSaved,
}: {
  mode: 'demo' | 'live';
  kind: 'avatar' | 'logo';
  src: string | null;
  name: string;
  companyId?: string;
  /** Called after a successful save so the parent can refresh. */
  onSaved?: (url: string | null) => void;
}) {
  const t = useTranslations(kind === 'logo' ? 'settings' : 'profile');
  const te = useTranslations('errors');
  const { refreshDemo } = useDemo();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Allow re-picking the same file after a remove.
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    try {
      const size = kind === 'logo' ? LOGO_SIZE : AVATAR_SIZE;
      const dataUrl = await fileToSquareDataUrl(file, size);

      let saved: string | null;
      if (mode === 'demo') {
        if (kind === 'logo') {
          demoSetCompanyLogo(dataUrl);
        } else {
          demoSetAvatar(dataUrl);
        }
        refreshDemo();
        saved = dataUrl;
      } else {
        saved =
          kind === 'logo' && companyId
            ? await uploadCompanyLogo(companyId, dataUrl)
            : await uploadAvatar(dataUrl);
      }

      toast.success(t(kind === 'logo' ? 'logoUpdated' : 'photoUpdated'));
      onSaved?.(saved);
    } catch (err) {
      const key =
        err instanceof ImageError ? err.message : 'unexpected';
      toast.error(te(key as never));
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    setBusy(true);
    try {
      // Demo clears the field locally; Live clears it in the DB.
      // (The storage object is replaced on the next upload.)
      if (mode === 'demo') {
        if (kind === 'logo') demoSetCompanyLogo(null);
        else demoSetAvatar(null);
        refreshDemo();
      } else if (kind === 'avatar') {
        await uploadAvatar(TRANSPARENT_PX);
      }
      toast.success(t(kind === 'logo' ? 'logoRemoved' : 'photoRemoved'));
      onSaved?.(null);
    } catch (err) {
      toast.error(te((err as Error).message as never));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      <div className="relative">
        <Avatar
          src={src}
          name={kind === 'logo' ? 'Logo' : name}
          id={`${kind}-${name}`}
          size={kind === 'logo' ? 'lg' : 'xl'}
          shape={kind === 'logo' ? 'square' : 'circle'}
          className={kind === 'logo' ? 'bg-white' : undefined}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          aria-label={t(kind === 'logo' ? 'changeLogo' : 'changePhoto')}
          title={t(kind === 'logo' ? 'changeLogo' : 'changePhoto')}
          className="absolute -bottom-1 -end-1 flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg ring-2 ring-white transition hover:bg-brand-700 disabled:opacity-60"
        >
          <Camera className="h-4 w-4" />
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => void onPick(e)}
          tabIndex={-1}
          aria-hidden
        />
        <p className="text-xs text-slate-400">
          {t(kind === 'logo' ? 'logoHint' : 'photoHint')}
        </p>
        {src ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void onRemove()}
            className="self-start text-red-600 hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t(kind === 'logo' ? 'removeLogo' : 'removePhoto')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** 1×1 transparent PNG used to clear a live avatar. */
const TRANSPARENT_PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';