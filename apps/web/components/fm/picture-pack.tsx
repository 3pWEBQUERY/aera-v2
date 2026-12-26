import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '@aera/core/fm';
import { ApiError } from '@/lib/api';
import { readPicturePack, type Candidate, type PictureTarget } from '@/lib/fm-pictures';
import { holdPage, uploadMedia } from '@/lib/upload';
import { useMessages } from '../i18n';

function Preview({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img ref={image} alt="" loading="lazy" width={52} height={52} />;
}

type Props = {
  data: Snapshot;
  busy: boolean;
  pending: (active: boolean) => void;
  exists: (item: PictureTarget) => boolean;
  apply: (item: PictureTarget, id: string) => void;
  room: { players: number; venues: number };
};

export function PicturePack({ data, busy, pending, exists, apply, room }: Props) {
  const { fm: t } = useMessages();
  const [entries, setEntries] = useState<Candidate[]>([]);
  const [marked, mark] = useState<Set<Candidate>>(new Set());
  const [consent, agree] = useState(false);
  const [notice, say] = useState('');
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const missing = entries.filter((row) => !exists(row.target));
  const selected = missing.filter((row) => marked.has(row));
  const tooMany =
    selected.filter(({ target }) => target.kind === 'player').length > room.players ||
    selected.filter(({ target }) => target.kind === 'venue').length > room.venues;

  function choose(next: Set<Candidate>) {
    mark(next);
    agree(false);
  }
  async function preview(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file || busy) return;
    pending(true);
    setEntries([]);
    choose(new Set());
    say('');
    try {
      const { entries: found, skipped } = await readPicturePack(file, data);
      setEntries(found);
      const ignored = skipped + found.filter((row) => exists(row.target)).length;
      say(ignored ? t.skippedPhoto + ' · ' + ignored : found.length ? '' : t.noResults);
    } catch (error) {
      say(error instanceof Error && error.message === 'career' ? t.packCareer : t.packInvalid);
    } finally {
      pending(false);
    }
  }

  async function transfer() {
    if (busy || !consent || !selected.length || tooMany || stop.current) return;
    const control = new AbortController();
    const done = new Set<Candidate>();
    const ids = new Map<File, string>();
    stop.current = control;
    pending(true);
    let warning = '';
    try {
      await holdPage(async () => {
        for (const row of selected) {
          if (control.signal.aborted) break;
          say(done.size + ' / ' + selected.length + ' …');
          const id =
            ids.get(row.file) ??
            (
              await uploadMedia(row.file, {
                kind: 'image',
                purpose: 'public_image',
                signal: control.signal,
              })
            ).id;
          ids.set(row.file, id);
          apply(row.target, id);
          done.add(row);
        }
      });
    } catch (error) {
      if (!control.signal.aborted)
        warning =
          error instanceof ApiError && error.status === 429 ? t.packWait : t.setupCheckTheImageAndUpload;
    } finally {
      stop.current = null;
      choose(new Set(selected.filter((row) => !done.has(row))));
      pending(false);
      say(
        [done.size + ' / ' + selected.length, done.size ? t.packSave : '', warning]
          .filter(Boolean)
          .join(' · '),
      );
    }
  }
  return (
    <div className="fm-inset fm-stack fm-pack">
      <strong>{t.packTitle}</strong>
      <small>{t.packHint}</small>
      <label className="fm-field">
        {t.packChoose}
        <input
          type="file"
          accept=".ovateobilder"
          onChange={(ev) => void preview(ev.currentTarget)}
          disabled={busy}
        />
      </label>
      {missing.length > 0 && (
        <fieldset disabled={busy} className="fm-stack">
          <legend>
            {t.select} · {selected.length} / {missing.length}
          </legend>
          <div className="fm-row">
            <label className="fm-check">
              <input
                type="checkbox"
                checked={selected.length === missing.length}
                onChange={(ev) => choose(new Set(ev.target.checked ? missing : []))}
              />
              {t.all}
            </label>
            <button
              type="button"
              className="btn small"
              onClick={() => choose(new Set(missing.filter((row) => row.target.kind === 'player')))}
            >
              {t.portraits}
            </button>
          </div>
          <div className="fm-desk-scroll">
            {missing.map((row) => (
              <label className="fm-check" key={JSON.stringify(row.target)}>
                <input
                  type="checkbox"
                  checked={marked.has(row)}
                  onChange={(ev) => {
                    const next = new Set(marked);
                    if (ev.target.checked) next.add(row);
                    else next.delete(row);
                    choose(next);
                  }}
                />
                <Preview file={row.file} />
                <span>
                  {row.target.name}
                  <br />
                  <small>
                    {row.target.kind === 'player'
                      ? t.player
                      : row.target.kind === 'crest'
                        ? t.crestFM
                        : t.stadium}{' '}
                    · #{row.id}
                  </small>
                </span>
              </label>
            ))}
          </div>
          {tooMany && <p role="alert">{t.packLimit}</p>}
          <label className="fm-check">
            <input
              type="checkbox"
              checked={consent}
              disabled={!selected.length || tooMany}
              onChange={(ev) => agree(ev.target.checked)}
            />
            {t.packRights}
          </label>
          <button
            type="button"
            className="btn primary"
            disabled={!consent || !selected.length || tooMany}
            onClick={() => void transfer()}
          >
            {t.packUpload} · {selected.length}
          </button>
        </fieldset>
      )}
      {busy && stop.current && (
        <button className="btn" type="button" onClick={() => stop.current?.abort()}>
          {t.cancel}
        </button>
      )}
      <span role="status">{notice}</span>
    </div>
  );
}
