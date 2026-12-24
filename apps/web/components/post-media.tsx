'use client';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { fileSize, linkTo } from '@/lib/files';
import type { MediaItem, Poll } from '@/lib/types';
import { useLocale, useMessages } from './i18n';
import { Icon } from './icons';
import { eventDate } from './page-parts';
import { useAction } from './use-action';

export function FileDownload({ media }: { media: MediaItem }) {
  const t = useMessages().site;
  const locale = useLocale();
  const { run, pending, error } = useAction();
  const title = media.title ?? media.file_name;
  const [ending] = /[^.]+$/.exec(media.file_name) ?? [];
  return (
    <div className="attached">
      <strong>{title}</strong>
      <button
        type="button"
        className="btn small"
        aria-disabled={pending !== null}
        // Der Bucket schickt die Datei als Anhang, die Seite bleibt also stehen.
        onClick={() => run('load', async () => location.assign(await linkTo(media.id)))}
      >
        <Icon name="download" size={16} />
        {t.download}
        <span className="vh"> {title}</span>
        <small>
          {media.title && ending && `${ending.toUpperCase()} · `}
          {fileSize(media.size_bytes, locale)}
        </small>
      </button>
      <p className="sub" role="status">
        {pending && t.preparing}
      </p>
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
  send = (option_ids) => api<Poll>('PUT', `/posts/${postId}/vote`, { option_ids }),
}: {
  postId: string;
  poll: Poll;
  signIn: string | null;
  /** In der Ansicht als Fan zählt keine Stimme. */
  preview?: boolean;
  send?: (optionIds: string[]) => Promise<Poll>;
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
        setPoll(await send(chosen));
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
