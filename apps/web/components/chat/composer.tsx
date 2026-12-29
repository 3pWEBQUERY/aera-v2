'use client';
import { CHAT_IMAGES_MAX } from '@aera/core/forum';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import type { TextBlock } from '@aera/core/rich-text';
import { useId, useRef, useState } from 'react';
import { mediaPath } from '@/lib/images';
import { ForumText } from '../forum/text';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';

export interface Draft {
  blocks: TextBlock[];
  media_ids?: string[];
  author_name?: string;
}

/** Eingabe für eine Nachricht oder eine Änderung daran. */
export function ChatComposer({
  label,
  forumId,
  initial = [],
  images: withImages = true,
  needsName = false,
  autoFocus = false,
  action,
  onSend,
  onCancel,
}: {
  label: string;
  forumId: string;
  initial?: TextBlock[];
  /** Beim Ändern bleiben die Bilder, wie sie sind. */
  images?: boolean;
  needsName?: boolean;
  autoFocus?: boolean;
  /** Text der Schaltfläche. */
  action?: string;
  onSend: (draft: Draft) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const t = useMessages();
  const c = t.chat;
  const id = useId();
  const [blocks, setBlocks] = useState(initial);
  const [images, setImages] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [nameMissing, setNameMissing] = useState(false);
  const [tools, setTools] = useState(false);
  /** Nach dem Senden beginnt ein leeres Feld, in dem es gleich weitergeht. */
  const [round, setRound] = useState(0);
  const { run, pending, error } = useAction();
  const upload = useUpload('community', undefined, forumId);
  const input = useRef<HTMLInputElement>(null);
  const empty = !blocks.length && !images.length;

  function submit() {
    if (pending !== null) return;
    if (empty || upload.busy) return document.getElementById(id)?.focus();
    const missing = needsName && !name.trim();
    setNameMissing(missing);
    if (missing) return document.getElementById(`${id}-name`)?.focus();
    void run('send', async () => {
      await onSend({
        blocks,
        ...(images.length && { media_ids: images }),
        ...(needsName && { author_name: name.trim() }),
      });
      setBlocks([]);
      setImages([]);
      setRound((n) => n + 1);
    });
  }
  async function pick(files: File[]) {
    for (const file of files.slice(0, CHAT_IMAGES_MAX - images.length)) {
      if (!upload.valid(file)) return;
      const media = await upload.upload(file);
      if (!media) return;
      setImages((list) => [...list, media.id]);
    }
  }
  const problem = nameMissing ? t.comments.nameMissing : upload.error || error;
  return (
    <form
      className="composer chat-composer"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onPaste={(event) => {
        const files = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'));
        if (!files.length || !withImages || upload.busy) return;
        event.preventDefault();
        void pick(files);
      }}
    >
      {images.length > 0 && (
        <ul className="chat-chosen">
          {images.map((image, i) => (
            <li key={image}>
              <img src={mediaPath(image, 'thumbnail')} alt="" />
              <button
                type="button"
                className="icon-btn"
                aria-label={t.forum.form.removeImage(i + 1)}
                onClick={() => setImages((list) => list.filter((other) => other !== image))}
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {needsName && (
        <div className="field">
          <label htmlFor={`${id}-name`}>{t.comments.name}</label>
          <input
            id={`${id}-name`}
            autoComplete="nickname"
            maxLength={80}
            value={name}
            aria-invalid={nameMissing}
            aria-describedby={`${id}-hinweis ${id}-fehler`}
            onChange={({ target }) => setName(target.value)}
          />
          <small id={`${id}-hinweis`}>{t.comments.nameHint}</small>
        </div>
      )}
      <div className="chat-write">
        {withImages && (
          <>
            <button
              type="button"
              className="icon-btn"
              aria-label={c.addImages}
              title={c.addImages}
              aria-disabled={upload.busy || images.length >= CHAT_IMAGES_MAX}
              onClick={() => !upload.busy && images.length < CHAT_IMAGES_MAX && input.current?.click()}
            >
              <Icon name="art" />
            </button>
            <input
              ref={input}
              type="file"
              hidden
              multiple
              accept={IMAGE_TYPES.join(',')}
              aria-label={c.addImages}
              onChange={({ target }) => {
                void pick([...(target.files ?? [])]);
                target.value = '';
              }}
            />
          </>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label={c.format}
          title={c.format}
          aria-expanded={tools}
          onClick={() => setTools(!tools)}
        >
          <Icon name="text" />
        </button>
        <ForumText
          key={round}
          id={id}
          label={label}
          hint={label}
          value={round ? [] : initial}
          forumId={forumId}
          describedBy={`${id}-fehler`}
          autoFocus={autoFocus || round > 0}
          tools={tools}
          onEnter={submit}
          onChange={setBlocks}
        />
        <button
          className="chat-submit"
          aria-label={action ?? t.inbox.send}
          title={action ?? t.inbox.send}
          aria-disabled={empty || upload.busy || pending !== null}
        >
          {action ? (
            <Icon name="ok" />
          ) : (
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m21 3-7 18-3.5-7.5L3 10 21 3Zm0 0L10.5 13.5" />
            </svg>
          )}
        </button>
      </div>
      <p className="sub" role="status">
        {upload.busy && t.forum.form.uploading(Math.round(upload.progress * 100))}
      </p>
      <p className="err" role="alert" id={`${id}-fehler`}>
        {problem}
      </p>
      {onCancel && (
        <button type="button" className="btn small quiet self-start" onClick={onCancel}>
          {t.comments.cancel}
        </button>
      )}
    </form>
  );
}
