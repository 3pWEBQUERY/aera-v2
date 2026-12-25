'use client';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { TIER_IMAGE_PLACEMENTS, type TierImagePlacement } from '@aera/core/page';
import { useRef, useState } from 'react';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import type { useUpload } from '../use-upload';
import { TierPreview, type PreviewTier } from './tier-preview';
import { ImageEditor, type ImageDraft } from './image-editor';

export type TierPicture = { image: ImageDraft | null; image_placement: TierImagePlacement };

export function TierImage({
  value,
  onChange,
  upload,
  preview,
}: {
  value: TierPicture;
  onChange: (next: TierPicture) => void;
  upload: ReturnType<typeof useUpload>;
  preview: PreviewTier;
}) {
  const area = useMessages().area;
  const t = area.editor.cardImage;
  const input = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLSpanElement>(null);
  const [draft, setDraft] = useState<ImageDraft | null>(null);
  const { image, image_placement } = value;
  return (
    <>
      <fieldset>
        <legend>{t.title}</legend>
        <div className="radios">
          {TIER_IMAGE_PLACEMENTS.map((mode) => (
            <label key={mode}>
              <input
                type="radio"
                name="tier-image-placement"
                checked={mode === image_placement}
                onChange={() => onChange({ ...value, image_placement: mode })}
              />
              {t[mode]}
            </label>
          ))}
        </div>
        <div className="actions start">
          <button
            type="button"
            className="btn small"
            disabled={upload.busy}
            onClick={() => input.current?.click()}
          >
            <Icon name="art" size={16} />
            {upload.busy ? area.uploading : image ? t.change : t.add}
          </button>
          {image && (
            <>
              <button
                type="button"
                className="btn small"
                disabled={upload.busy}
                aria-label={t.adjust}
                onClick={() => setDraft(image)}
              >
                <Icon name="crop" size={16} />
                {area.cover.adjustShort}
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={upload.busy}
                aria-label={t.remove}
                title={t.remove}
                onClick={() => onChange({ ...value, image: null })}
              >
                <Icon name="trash" size={18} />
              </button>
            </>
          )}
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept={IMAGE_TYPES.join(',')}
          data-testid="tier-image-file"
          onChange={async ({ target }) => {
            const file = target.files?.[0];
            target.value = '';
            if (!file || !upload.valid(file)) return;
            const media = await upload.upload(file);
            if (media) setDraft({ media_id: media.id });
          }}
        />
        {upload.error && (
          <p role="alert" className="err">
            {upload.error}
          </p>
        )}
      </fieldset>
      <div className="field">
        <strong>{t.preview}</strong>
        <TierPreview tier={preview} picture={{ image: draft ?? image, image_placement }} frame={frame} />
        {image_placement === 'background' && <p className="sub">{t.hint}</p>}
      </div>
      {draft && (
        <ImageEditor
          title={t.adjust}
          saveLabel={t.apply}
          draft={draft}
          frame={frame}
          onSave={async (crop) => {
            onChange({ ...value, image: { ...draft, crop } });
            // Nach dem Schliessen ist die Vorschau auch auf kleinen Bildschirmen zu sehen.
            requestAnimationFrame(() => frame.current?.parentElement?.scrollIntoView({ block: 'nearest' }));
          }}
          onClose={() => setDraft(null)}
        />
      )}
    </>
  );
}
