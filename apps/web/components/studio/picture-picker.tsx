'use client';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { useRef, type ReactNode } from 'react';
import { imagePath } from '@/lib/images';
import { svgLogo } from '@/lib/svg-logo';
import type { ApiImage } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';

/** Ein Bild der Seite wählen, wechseln oder entfernen. Gesichert wird sofort. */
export function PicturePicker({
  image,
  className,
  texts,
  testId,
  allowSvg = false,
  preview,
  onChange,
}: {
  image: ApiImage | null;
  className: string;
  texts: { image: string; add: string; change: string; remove: string };
  testId: string;
  allowSvg?: boolean;
  preview?: ReactNode;
  onChange: (id: string | null, svg: boolean) => Promise<void>;
}) {
  const { area: t, studio } = useMessages();
  const input = useRef<HTMLInputElement>(null);
  const picture = useUpload('public_image');
  const { run, pending, error, setError } = useAction();
  const busy = !!pending || picture.busy;
  return (
    <>
      <div className="logo-row">
        {image && (preview ?? <img className={className} src={imagePath(image)} alt={texts.image} />)}
        <button
          type="button"
          className="btn"
          aria-disabled={busy}
          onClick={() => !busy && input.current?.click()}
        >
          <Icon name="art" size={18} />
          {busy ? t.uploading : image ? texts.change : texts.add}
        </button>
        {image && !busy && (
          <button
            type="button"
            className="btn quiet"
            onClick={() => run('remove', () => onChange(null, false))}
          >
            {texts.remove}
          </button>
        )}
        <input
          ref={input}
          type="file"
          hidden
          accept={allowSvg ? [...IMAGE_TYPES, 'image/svg+xml', '.svg'].join(',') : IMAGE_TYPES.join(',')}
          data-testid={testId}
          onChange={async ({ target }) => {
            const file = target.files?.[0];
            target.value = '';
            if (!file) return;
            await run('save', async () => {
              const svg = allowSvg && (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name));
              const upload = svg ? await svgLogo(file).catch(() => null) : file;
              if (!upload) return setError(studio.looks.logoInvalid);
              if (!picture.valid(upload)) return;
              const media = await picture.upload(upload);
              if (media) await onChange(media.id, svg);
            });
          }}
        />
      </div>
      <p className="err" role="alert">
        {error || picture.error}
      </p>
    </>
  );
}
