'use client';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { useRef } from 'react';
import { imagePath } from '@/lib/images';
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
  onChange,
}: {
  image: ApiImage | null;
  className: string;
  texts: { image: string; add: string; change: string; remove: string };
  testId: string;
  onChange: (id: string | null) => Promise<void>;
}) {
  const t = useMessages().area;
  const input = useRef<HTMLInputElement>(null);
  const picture = useUpload('public_image');
  const { run, error } = useAction();
  const save = (id: string | null) => run('save', () => onChange(id));
  return (
    <>
      <div className="logo-row">
        {image && <img className={className} src={imagePath(image)} alt={texts.image} />}
        <button
          type="button"
          className="btn"
          aria-disabled={picture.busy}
          onClick={() => !picture.busy && input.current?.click()}
        >
          <Icon name="art" size={18} />
          {picture.busy ? t.uploading : image ? texts.change : texts.add}
        </button>
        {image && !picture.busy && (
          <button type="button" className="btn quiet" onClick={() => save(null)}>
            {texts.remove}
          </button>
        )}
        <input
          ref={input}
          type="file"
          hidden
          accept={IMAGE_TYPES.join(',')}
          data-testid={testId}
          onChange={async ({ target }) => {
            const file = target.files?.[0];
            target.value = '';
            if (!file || !picture.valid(file)) return;
            const media = await picture.upload(file);
            if (media) await save(media.id);
          }}
        />
      </div>
      <p className="err" role="alert">
        {picture.error || error}
      </p>
    </>
  );
}
