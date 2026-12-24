'use client';
import {
  OWN_PACK_IMAGES_GOOD,
  OWN_PACK_IMAGES_MAX,
  OWN_PACK_NAME_MAX,
  PACK_IMAGE_MAX_BYTES,
  PACK_IMAGE_MIN_SIZE,
  PACK_IMAGE_SIZE,
} from '@aera/core/avatar-packs';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { uploadProblem } from '@aera/core/uploads';
import { useEffect, useId, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { mediaPath } from '@/lib/images';
import type { AvatarPackView } from '@/lib/types';
import { uploadMedia } from '@/lib/upload';
import { errorText } from '@/messages';
import { Confirm, FormSheet } from '../area/sheet';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';

/** So viele Bilder laden gleichzeitig. */
const PARALLEL = 3;

/** Was für eigene Bilder gilt: Form, Grösse, Format und Anzahl. */
export function PackGuide() {
  const t = useMessages().avatars.own;
  const mb = PACK_IMAGE_MAX_BYTES / 1024 / 1024;
  const rows = t.guide(PACK_IMAGE_SIZE, PACK_IMAGE_MIN_SIZE, mb, OWN_PACK_IMAGES_GOOD, OWN_PACK_IMAGES_MAX);
  return (
    <div className="pack-guide">
      <figure>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <rect x="1" y="1" width="118" height="118" rx="6" />
          <circle cx="60" cy="60" r="58" />
          <circle className="head" cx="60" cy="48" r="17" />
          <path className="head" d="M28 96a32 26 0 0 1 64 0z" />
        </svg>
        <figcaption>{t.circle}</figcaption>
      </figure>
      <dl>
        {rows.map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Kürzere Seite in Pixeln, oder null, wenn der Browser das Bild nicht lesen kann. */
const shortSide = (file: File) =>
  createImageBitmap(file).then(
    (bitmap) => {
      const side = Math.min(bitmap.width, bitmap.height);
      bitmap.close();
      return side;
    },
    () => null,
  );

/** Ein Bild im Paket. Ohne `id` lädt es noch hoch. */
interface Entry {
  key: string;
  id: string | null;
}

/** Eigenes Paket anlegen oder ändern. */
export function PackEditor({
  pack,
  active,
  onDone,
  onDeleted,
  onClose,
}: {
  pack: AvatarPackView | null;
  /** Das Paket ist gerade gewählt. */
  active: boolean;
  onDone: () => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const messages = useMessages();
  const t = messages.avatars.own;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<Entry[]>(
    () => pack?.images.map(({ media_id }) => ({ key: media_id, id: media_id })) ?? [],
  );
  const [problems, setProblems] = useState<string[]>([]);
  const [wrong, setWrong] = useState<{ name?: string; images?: string }>({});
  const [over, setOver] = useState(false);
  const [asking, setAsking] = useState(false);
  const { run, pending, error } = useAction();
  const stop = useRef<AbortController>(null);
  const queue = useRef<{ key: string; file: File }[]>([]);
  const running = useRef(0);
  useEffect(() => {
    const controller = new AbortController();
    stop.current = controller;
    return () => controller.abort();
  }, []);

  const drop = (key: string) => {
    queue.current = queue.current.filter((job) => job.key !== key);
    setEntries((all) => all.filter((entry) => entry.key !== key));
  };
  const fail = (file: File, text: string) => setProblems((all) => [...all, `${file.name}: ${text}`]);

  async function send({ key, file }: { key: string; file: File }) {
    const signal = stop.current!.signal;
    try {
      const side = await shortSide(file);
      if (side !== null && side < PACK_IMAGE_MIN_SIZE) {
        drop(key);
        return fail(file, t.tooSmall(PACK_IMAGE_MIN_SIZE));
      }
      const media = await uploadMedia(file, { kind: 'image', purpose: 'avatar_pack', signal });
      setEntries((all) => all.map((entry) => (entry.key === key ? { ...entry, id: media.id } : entry)));
    } catch (err) {
      if (signal.aborted) return;
      drop(key);
      fail(file, errorText(messages, err instanceof ApiError ? err.code : 'internal_error'));
    }
  }
  function work() {
    while (running.current < PARALLEL && queue.current.length) {
      const job = queue.current.shift()!;
      running.current++;
      void send(job).finally(() => {
        running.current--;
        if (!stop.current?.signal.aborted) work();
      });
    }
  }
  function add(files: File[]) {
    setWrong({});
    setProblems([]);
    const good = files.filter((file) => {
      const problem = uploadProblem('image', file) ?? (file.size > PACK_IMAGE_MAX_BYTES ? 'too_large' : null);
      if (problem === 'unsupported') fail(file, messages.upload.unsupported.image);
      else if (problem) fail(file, t.tooLarge(PACK_IMAGE_MAX_BYTES / 1024 / 1024));
      return !problem;
    });
    const room = OWN_PACK_IMAGES_MAX - entries.length;
    if (good.length > room) setProblems((all) => [...all, t.tooMany(OWN_PACK_IMAGES_MAX)]);
    const jobs = good.slice(0, room).map((file) => ({ key: crypto.randomUUID(), file }));
    setEntries((all) => [...all, ...jobs.map(({ key }) => ({ key, id: null }))]);
    queue.current.push(...jobs);
    work();
  }

  const loading = entries.filter((entry) => entry.id === null).length;
  const before = pack?.images.map((image) => image.media_id).join() ?? '';
  const path = `/creators/me/avatar-packs${pack ? `/${pack.id}` : ''}`;
  return (
    <FormSheet
      title={pack ? t.edit(pack.name) : t.add}
      action={t.save}
      changed={entries.map((entry) => entry.id).join() !== before}
      pending={pending !== null || loading > 0}
      error={error}
      onChange={() => setWrong({})}
      onClose={onClose}
      onSubmit={(form) => {
        if (loading) return;
        const name = String(form.get('name') ?? '').trim();
        const errors = {
          ...(!name && { name: t.nameMissing }),
          ...(!entries.length && { images: t.imagesMissing }),
        };
        setWrong(errors);
        if (errors.name) return document.getElementById(`${id}-name`)?.focus();
        if (errors.images) return document.getElementById(`${id}-add`)?.focus();
        void run('save', async () => {
          await api(pack ? 'PUT' : 'POST', path, { name, media_ids: entries.map((entry) => entry.id) });
          onDone();
        });
      }}
      extra={
        pack && (
          <button type="button" className="btn quiet" onClick={() => setAsking(true)}>
            {t.remove}
          </button>
        )
      }
    >
      <div className="field short-field">
        <label htmlFor={`${id}-name`}>{t.name}</label>
        <input
          id={`${id}-name`}
          name="name"
          maxLength={OWN_PACK_NAME_MAX}
          autoComplete="off"
          placeholder={t.nameExample}
          defaultValue={pack?.name}
          aria-invalid={Boolean(wrong.name)}
          aria-describedby={`${id}-name-error`}
        />
        <p className="err" id={`${id}-name-error`}>
          {wrong.name}
        </p>
      </div>
      <section className="stack" aria-labelledby={`${id}-images`}>
        <div className="between">
          <h3 id={`${id}-images`}>{t.images}</h3>
          <span className="sub" role="status">
            {loading
              ? t.loading(entries.length - loading, entries.length)
              : t.count(entries.length, OWN_PACK_IMAGES_MAX)}
          </span>
        </div>
        <button
          type="button"
          id={`${id}-add`}
          className={over ? 'pack-drop over' : 'pack-drop'}
          aria-describedby={`${id}-images-error`}
          onClick={() => input.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            add([...event.dataTransfer.files]);
          }}
        >
          <Icon name="upload" />
          <strong>{t.choose}</strong>
          <span>{t.drop}</span>
        </button>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={IMAGE_TYPES.join(',')}
          data-testid="pack-files"
          onChange={({ target }) => {
            const files = [...(target.files ?? [])];
            target.value = '';
            add(files);
          }}
        />
        <p className="err" id={`${id}-images-error`}>
          {wrong.images}
        </p>
        <div role="alert">
          {problems.length > 0 && (
            <ul className="err pack-problems">
              {problems.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          )}
        </div>
        {entries.length > 0 && (
          <ul className="pack-tiles">
            {entries.map((entry, i) => (
              <li key={entry.key}>
                {entry.id ? (
                  <img src={mediaPath(entry.id, 'thumbnail')} alt={t.imageNumber(i + 1)} />
                ) : (
                  <span className="waiting" />
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.removeImage(i + 1)}
                  onClick={() => drop(entry.key)}
                >
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {pack && <p className="sub">{t.keep}</p>}
      </section>
      <section className="stack" aria-labelledby={`${id}-guide`}>
        <h3 id={`${id}-guide`}>{t.guideTitle}</h3>
        <PackGuide />
      </section>
      {asking && (
        <Confirm
          title={t.removeTitle(pack!.name)}
          text={active ? t.removeActive : t.removeText}
          action={t.remove}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            run('remove', async () => {
              await api('DELETE', path);
              onDeleted();
            }).finally(() => setAsking(false))
          }
        />
      )}
    </FormSheet>
  );
}
