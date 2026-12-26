'use client';
import { ATTACHMENTS_MAX, FAN_FILE_MAX_BYTES } from '@aera/core/inbox';
import {
  AUDIO_TYPES,
  FILE_ENDINGS,
  titleFrom,
  uploadProblem,
  VIDEO_TYPES,
  type UploadKind,
} from '@aera/core/uploads';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { useRef, useState } from 'react';
import { imagePath, mediaPath } from '@/lib/images';
import { formatPrice, parsePrice } from '@/lib/money';
import type { Message, Money } from '@/lib/types';
import { PriceField } from '../area/offer-editors';
import { inRange } from '../area/price-range';
import { AudioPlayer } from '../audio-player';
import { BuyButton } from '../checkout/context';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { FileDownload } from '../post-media';
import { useUpload } from '../use-upload';
import { VideoPlayer } from '../video-player';

/** Anhänge einer Nachricht. Gesperrte zeigen dem Fan nur ihre Art und den Weg zur Kasse (D-3). */
export function Attachments({
  message,
  mine,
  artist,
}: {
  message: Pick<Message, 'attachments' | 'unlock'>;
  mine: boolean;
  artist: string;
}) {
  const t = useMessages().inbox;
  const { attachments, unlock } = message;
  if (!attachments.length && !unlock) return null;
  const price = unlock && formatPrice(unlock.price.amount_minor, unlock.price.currency);
  const locked = attachments.some((item) => item.locked);
  return (
    <div className="sent-files">
      {attachments.map(({ kind, media, blurred }, i) =>
        !media ? (
          <div className="sealed" key={i}>
            {blurred && <img src={imagePath(blurred)} alt="" />}
            <span>
              <Icon name="lock" size={16} />
              {t.sealed[kind]}
            </span>
          </div>
        ) : kind === 'image' ? (
          <a key={media.id} href={mediaPath(media.id)} target="_blank" rel="noopener">
            <img
              src={mediaPath(media.id)}
              alt={media.alt_text ?? t.sentImage(media.file_name)}
              width={media.width ?? undefined}
              height={media.height ?? undefined}
            />
          </a>
        ) : kind === 'video' && media.status !== 'ready' ? (
          <div className="sealed" key={media.id}>
            <span>
              <Icon name="film" size={16} />
              {titleFrom(media.file_name)}
            </span>
          </div>
        ) : kind === 'video' ? (
          <VideoPlayer key={media.id} media={media} artist={artist} />
        ) : kind === 'audio' ? (
          <AudioPlayer key={media.id} media={media} artist={artist} />
        ) : (
          <FileDownload key={media.id} media={media} />
        ),
      )}
      {unlock && locked && (
        <BuyButton
          className="btn primary"
          item={{ kind: 'message_unlock', id: unlock.id, currency: unlock.price.currency }}
        >
          {t.unlock(price!)}
        </BuyButton>
      )}
      {unlock && !locked && (
        <small className="paid">
          {price} · {unlock.unlocked ? t.unlocked : mine ? t.notUnlocked : ''}
        </small>
      )}
    </div>
  );
}

export interface Attached {
  files: { id: string; name: string; kind: UploadKind }[];
  paid: boolean;
  price: string;
}
export const nothingAttached: Attached = { files: [], paid: false, price: '' };
/** Preis der Anhänge: null, wenn sie nichts kosten, und undefined, solange er nicht stimmt. */
export function unlockPrice({ files, paid, price }: Attached, currency: string): Money | null | undefined {
  return salePrice(!!files.length && paid, price, currency);
}
export function salePrice(paid: boolean, price: string, currency: string): Money | null | undefined {
  if (!paid) return null;
  const amount = parsePrice(price);
  return inRange(amount) ? { currency, amount_minor: amount } : undefined;
}

const ACCEPT = [
  ...IMAGE_TYPES,
  ...VIDEO_TYPES,
  ...AUDIO_TYPES,
  ...FILE_ENDINGS.map((ending) => `.${ending}`),
].join(',');
/** Bild, Video und Audio zeigt die Nachricht gleich an, alles andere geht als Datei. */
const kindOf = (file: File): UploadKind =>
  (['image', 'video', 'audio'] as const).find((kind) => !uploadProblem(kind, file)) ?? 'file';

export interface AttachOptions {
  currency: string;
  /** Ob ein Preis möglich ist und warum nicht. Fans verlangen nie einen. */
  sale: 'open' | 'payout' | 'none';
  /** Gespräch, in das ein Fan schickt. */
  conversationId?: string;
  /** Warum es gerade noch nicht geht. */
  wait?: string;
  /** Schaltfläche mit Text statt nur mit Zeichen. */
  named?: boolean;
}

/** Wahl der Dateien im Textfeld. `row` steht neben dem Textfeld, `list` darüber. */
export function useAttach(
  value: Attached,
  change: (update: (old: Attached) => Attached) => void,
  { currency, sale, conversationId, wait, named }: AttachOptions,
) {
  const { inbox: t } = useMessages();
  const upload = useUpload('message', conversationId);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [problem, setProblem] = useState('');
  const full = value.files.length >= ATTACHMENTS_MAX;
  const add = async (chosen: File[]) => {
    for (const file of chosen.slice(0, ATTACHMENTS_MAX - value.files.length)) {
      const kind = kindOf(file);
      setProblem(conversationId && file.size > FAN_FILE_MAX_BYTES ? t.attachTooLarge : '');
      if (conversationId && file.size > FAN_FILE_MAX_BYTES) return;
      if (!upload.valid(file, kind)) return;
      setName(file.name);
      const media = await upload.upload(file, kind);
      if (!media) return;
      change((old) => ({ ...old, files: [...old.files, { id: media.id, name: file.name, kind }] }));
    }
  };
  return {
    busy: upload.busy,
    /** Ergibt den Preis oder undefined, wenn noch einer fehlt. */
    check() {
      const price = unlockPrice(value, currency);
      setInvalid(price === undefined);
      if (price === undefined) document.getElementById('unlock-price')?.focus();
      return price;
    },
    row: (
      <>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={ACCEPT}
          data-testid="message-file"
          onChange={({ target }) => {
            const chosen = [...(target.files ?? [])];
            target.value = '';
            void add(chosen);
          }}
        />
        <button
          type="button"
          className={named ? 'btn small' : 'icon-btn'}
          aria-label={named ? undefined : t.attach}
          aria-disabled={upload.busy || full}
          onClick={() => {
            if (wait) return setProblem(problem ? '' : wait);
            if (!upload.busy && !full) input.current?.click();
          }}
        >
          <Icon name="plus" size={named ? 16 : undefined} />
          {named && t.attach}
        </button>
      </>
    ),
    list: (
      <>
        {value.files.length > 0 && (
          <ul className="chosen-files" aria-label={t.attached}>
            {value.files.map((file) => (
              <li key={file.id}>
                {file.kind === 'image' ? (
                  <img src={mediaPath(file.id)} alt="" />
                ) : (
                  <Icon
                    name={({ audio: 'music', video: 'film' } as const)[file.kind as string] ?? 'file'}
                    size={18}
                  />
                )}
                <span className="clip">{file.name}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.detach(file.name)}
                  onClick={() =>
                    change((old) => ({ ...old, files: old.files.filter(({ id }) => id !== file.id) }))
                  }
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {upload.busy && (
          <div className="between">
            <span className="clip sub">{t.uploading(name, Math.round(upload.progress * 100))}</span>
            <button type="button" className="btn small" onClick={upload.cancel}>
              {t.uploadStop}
            </button>
          </div>
        )}
        {value.files.length > 0 && (
          <AttachmentPrice
            sale={sale}
            currency={currency}
            paid={value.paid}
            price={value.price}
            invalid={invalid}
            onPaid={(paid) => change((old) => ({ ...old, paid }))}
            onPrice={(price) => {
              setInvalid(false);
              change((old) => ({ ...old, price }));
            }}
          />
        )}
        <p className="err" role="alert">
          {upload.error}
        </p>
        <p className="sub" role="status">
          {(!wait || problem !== t.attachTooLarge) && problem}
        </p>
      </>
    ),
  };
}

export function AttachmentPrice({
  sale,
  currency,
  paid,
  price,
  invalid,
  onPaid,
  onPrice,
}: Pick<AttachOptions, 'sale' | 'currency'> & {
  paid: boolean;
  price: string;
  invalid: boolean;
  onPaid: (value: boolean) => void;
  onPrice: (value: string) => void;
}) {
  const { inbox: t, onboarding } = useMessages();
  return (
    <>
      {sale === 'payout' && <p className="sub">{t.sellPayout}</p>}
      {sale === 'open' && (
        <label className="check">
          <input type="checkbox" checked={paid} onChange={(e) => onPaid(e.target.checked)} />
          <span>
            <strong>{t.sell}</strong>
            <small>{t.sellText}</small>
          </span>
        </label>
      )}
      {sale === 'open' && paid && (
        <PriceField
          id="unlock-price"
          label={t.sellPrice}
          currency={currency}
          value={price}
          error={invalid ? onboarding.priceInvalid : undefined}
          onChange={onPrice}
        />
      )}
    </>
  );
}
