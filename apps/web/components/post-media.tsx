'use client';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { duration, fileSize } from '@/lib/files';
import type { MediaItem, Poll } from '@/lib/types';
import { useLocale, useMessages } from './i18n';
import { Icon } from './icons';
import { eventDate } from './page-parts';
import { useAction } from './use-action';

const linkTo = async (id: string) => (await api<{ url: string }>('POST', `/media/${id}/link`)).url;
/** Ein neuer Link wird frühestens nach dieser Zeit geholt, sonst liefe ein echter Fehler im Kreis. */
const RETRY_MS = 60_000;

/** Holt den Link zum Bucket erst beim Abspielen. Er gilt nur kurz; läuft er unterwegs ab, geht es mit einem neuen weiter. */
export function AudioPlayer({ media }: { media: MediaItem }) {
  const t = useMessages().site;
  const { run, pending, error, setError } = useAction();
  const [src, setSrc] = useState('');
  const at = useRef({ time: 0, loaded: 0 });
  const load = () =>
    run('play', async () => {
      const url = await linkTo(media.id);
      at.current.loaded = Date.now();
      setSrc(url);
    });
  return (
    <div className="attached">
      <strong>{media.file_name}</strong>
      {src ? (
        <audio
          key={src}
          src={src}
          controls
          autoPlay
          controlsList="nodownload"
          aria-label={media.file_name}
          onLoadedMetadata={({ currentTarget }) => (currentTarget.currentTime = at.current.time)}
          onTimeUpdate={({ currentTarget }) => {
            if (currentTarget.currentTime) at.current.time = currentTarget.currentTime;
          }}
          onError={() => {
            if (Date.now() - at.current.loaded > RETRY_MS) return void load();
            setSrc('');
            setError(t.playFailed);
          }}
        />
      ) : (
        <button type="button" className="btn small" aria-disabled={pending !== null} onClick={load}>
          <Icon name="play" size={16} />
          {t.play}
          <span className="vh"> {media.file_name}</span>
          {media.duration_ms ? <small>{duration(media.duration_ms)}</small> : null}
        </button>
      )}
      <p className="err" role="alert">
        {error}
      </p>
    </div>
  );
}

export function FileDownload({ media }: { media: MediaItem }) {
  const t = useMessages().site;
  const locale = useLocale();
  const { run, pending, error } = useAction();
  return (
    <div className="attached">
      <strong>{media.file_name}</strong>
      <button
        type="button"
        className="btn small"
        aria-disabled={pending !== null}
        // Der Bucket schickt die Datei als Anhang, die Seite bleibt also stehen.
        onClick={() => run('load', async () => location.assign(await linkTo(media.id)))}
      >
        <Icon name="download" size={16} />
        {t.download}
        <span className="vh"> {media.file_name}</span>
        <small>{fileSize(media.size_bytes, locale)}</small>
      </button>
      <p className="err" role="alert">
        {error}
      </p>
    </div>
  );
}

/** Umfrage (I-1). Das Ergebnis zeigt die API erst nach der eigenen Stimme oder nach dem Ende. */
export function PollBox({
  postId,
  poll: initial,
  signIn,
  preview,
}: {
  postId: string;
  poll: Poll;
  signIn: string | null;
  /** In der Ansicht als Fan zählt keine Stimme. */
  preview?: boolean;
}) {
  const t = useMessages().site;
  const locale = useLocale();
  const [poll, setPoll] = useState(initial);
  const [chosen, setChosen] = useState(initial.my_option_ids);
  const [changing, setChanging] = useState(false);
  const [problem, setProblem] = useState<'none' | 'signIn' | null>(null);
  const { run, pending, error } = useAction();
  const heading = useRef<HTMLHeadingElement>(null);

  const closed = poll.closes_at !== null && new Date(poll.closes_at) <= new Date();
  const voted = poll.my_option_ids.length > 0;
  const results = !changing && poll.options.every((option) => option.votes !== null);
  const total = poll.options.reduce((sum, option) => sum + (option.votes ?? 0), 0);

  function vote() {
    if (preview) return;
    setProblem(chosen.length ? null : 'none');
    if (!chosen.length) return;
    void run('vote', async () => {
      try {
        setPoll(await api<Poll>('PUT', `/posts/${postId}/vote`, { option_ids: chosen }));
        setChanging(false);
        heading.current?.focus();
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 401) throw err;
        setProblem('signIn');
      }
    });
  }
  const id = `umfrage-${postId}`;
  return (
    <section className="offer poll" aria-labelledby={id}>
      <h2 id={id} ref={heading} tabIndex={-1}>
        {poll.question}
      </h2>
      {results ? (
        <ul>
          {poll.options.map((option) => {
            const part = total ? Math.round(((option.votes ?? 0) / total) * 100) : 0;
            return (
              <li key={option.id}>
                <span>
                  {option.label}
                  {poll.my_option_ids.includes(option.id) && (
                    <>
                      {' '}
                      <Icon name="ok" size={15} />
                      <span className="vh">{t.myVote}</span>
                    </>
                  )}
                </span>
                <span>{part} %</span>
                <i aria-hidden="true" style={{ width: `${part}%` }} />
              </li>
            );
          })}
        </ul>
      ) : (
        <fieldset aria-labelledby={id} aria-describedby={`${id}-fehler`}>
          {poll.options.map((option) => (
            <label className="check" key={option.id}>
              <input
                type={poll.multiple_choice ? 'checkbox' : 'radio'}
                name={id}
                checked={chosen.includes(option.id)}
                // In der Ansicht im Editor schickte die Eingabetaste sonst den Beitrag ab.
                onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
                onChange={({ target }) => {
                  setProblem(null);
                  setChosen(
                    !poll.multiple_choice
                      ? [option.id]
                      : target.checked
                        ? [...chosen, option.id]
                        : chosen.filter((x) => x !== option.id),
                  );
                }}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </fieldset>
      )}
      <p className="err" role="alert" id={`${id}-fehler`}>
        {problem === 'none' && t.voteMissing}
        {problem === 'signIn' && (
          <>
            {t.voteSignIn} {signIn && <a href={signIn}>{t.signIn}</a>}
          </>
        )}
        {error}
      </p>
      {!results && (
        <button type="button" className="bbtn" aria-disabled={pending !== null} onClick={vote}>
          {t.vote}
        </button>
      )}
      <p className="sub">
        {[
          results && t.votes(total),
          !results && poll.multiple_choice && t.multiple,
          poll.closes_at && (closed ? t.pollClosed : t.pollEnds(eventDate(poll.closes_at, locale))),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {results && voted && !closed && (
        <button type="button" className="btn small" onClick={() => setChanging(true)}>
          {t.voteChange}
        </button>
      )}
    </section>
  );
}
