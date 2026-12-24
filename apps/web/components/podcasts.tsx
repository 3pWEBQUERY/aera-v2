'use client';
import { podcastApps } from '@aera/core/podcast';
import Link from 'next/link';
import { toDataURL } from 'qrcode';
import { useEffect, useId, useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import type { PodcastFeed } from '@/lib/types';
import { initials } from './creator-page';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';

const path = (feed: PodcastFeed) => `/library/podcasts/${feed.creator.id}`;

/** Creator, die ihr Audio für Podcast-Apps freigeben, mit dem persönlichen Link (I-9). */
export function Podcasts({ feeds: initial }: { feeds: PodcastFeed[] }) {
  const t = useMessages().podcasts;
  const [feeds, setFeeds] = useState(initial);
  const { run, pending, error } = useAction();
  const [said, setSaid] = useState('');
  const replace = (next: PodcastFeed) =>
    setFeeds((all) => all.map((feed) => (feed.creator.id === next.creator.id ? next : feed)));

  if (!feeds.length) {
    return (
      <div className="blank">
        <Icon name="music" size={26} />
        <span>
          <strong>{t.empty}</strong>
          <small>{t.emptyText}</small>
        </span>
        <Link className="btn small" href="/bibliothek">
          {t.toLibrary}
        </Link>
      </div>
    );
  }
  return (
    <div className="settings podcasts">
      <p className="sub">{t.intro}</p>
      <p className="err" role="alert">
        {error}
      </p>
      <p className="ok-line" role="status">
        {said}
      </p>
      {feeds.map((feed) => (
        <section className="panel" key={feed.creator.id} aria-label={feed.creator.name}>
          <header className="podcast-head">
            <span className="face" aria-hidden="true">
              {feed.creator.avatar ? (
                <img src={imagePath(feed.creator.avatar)} alt="" />
              ) : (
                initials(feed.creator.name)
              )}
            </span>
            <div>
              <h2>{feed.creator.name}</h2>
              <p className="sub">
                {[t.episodes(feed.episodes), feed.last_opened_at && t.connected].filter(Boolean).join(' · ')}
              </p>
            </div>
            {!feed.url && (
              <button
                type="button"
                className="btn primary small"
                aria-label={t.createFor(feed.creator.name)}
                aria-disabled={pending !== null}
                onClick={() =>
                  run(feed.creator.id, async () => replace(await api<PodcastFeed>('PUT', path(feed))))
                }
              >
                {t.create}
              </button>
            )}
          </header>
          {feed.url && (
            <FeedLink
              url={feed.url}
              say={setSaid}
              onReset={() =>
                run(feed.creator.id, async () => {
                  replace(await api<PodcastFeed>('POST', `${path(feed)}/reset`));
                  setSaid(t.resetDone);
                })
              }
            />
          )}
        </section>
      ))}
    </div>
  );
}

function FeedLink({ url, say, onReset }: { url: string; say: (text: string) => void; onReset: () => void }) {
  const t = useMessages().podcasts;
  const id = useId();
  const [qr, setQr] = useState('');
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    void toDataURL(url, { margin: 0, width: 344 }).then(setQr);
  }, [url]);
  const apps = podcastApps(url);
  return (
    <div className="inner stack">
      <div className="podcast-link">
        <div className="stack">
          <div className="field">
            <label htmlFor={id}>{t.link}</label>
            <input
              id={id}
              readOnly
              value={url}
              aria-describedby={`${id}-secret`}
              onFocus={({ target }) => target.select()}
            />
            <p className="sub" id={`${id}-secret`}>
              {t.secret}
            </p>
          </div>
          <div className="actions start">
            <button
              type="button"
              className="btn primary"
              onClick={() =>
                navigator.clipboard.writeText(url).then(
                  () => setNote(t.copied),
                  () => setNote(t.copyFailed),
                )
              }
            >
              <Icon name="copy" size={18} />
              {t.copy}
            </button>
            <span className="sub" role="status">
              {note}
            </span>
          </div>
          <div>
            <p className="podcast-apps-title">{t.openIn}</p>
            <div className="actions start">
              <a className="btn small" href={apps.pocketcasts}>
                Pocket Casts
              </a>
              <a className="btn small" href={apps.overcast}>
                Overcast
              </a>
            </div>
          </div>
        </div>
        {qr ? <img className="qr" src={qr} alt={t.qr} /> : <div className="qr" />}
      </div>
      <details>
        <summary>{t.how}</summary>
        <ol>
          {t.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="sub">{t.spotify}</p>
      </details>
      {asking ? (
        <div className="notice">
          <p>{t.resetAsk}</p>
          <div className="actions start">
            <button
              type="button"
              className="btn small"
              onClick={() => {
                setAsking(false);
                setNote('');
                say('');
                onReset();
              }}
            >
              {t.resetYes}
            </button>
            <button type="button" className="btn small" autoFocus onClick={() => setAsking(false)}>
              {t.resetNo}
            </button>
          </div>
        </div>
      ) : (
        <p className="podcast-reset">
          <button type="button" className="btn small quiet" onClick={() => setAsking(true)}>
            {t.reset}
          </button>
        </p>
      )}
    </div>
  );
}
