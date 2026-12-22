'use client';
import { LINK_LABEL_MAX, UTM_MAX } from '@aera/core/source';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { hostOf } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { Page, PostDraft, TrackingLink } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Shell } from './shell';

const UTM = ['utm_source', 'utm_medium', 'utm_campaign'] as const;

function NewLink({
  posts,
  onDone,
  onClose,
}: {
  posts: PostDraft[];
  onDone: (link: TrackingLink) => void;
  onClose: () => void;
}) {
  const { area, studio } = useMessages();
  const t = studio.shortLinks;
  const id = useId();
  const [missing, setMissing] = useState(false);
  const { run, pending, error } = useAction();
  return (
    <Dialog title={t.add} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const text = (name: string) => String(data.get(name) ?? '').trim();
          setMissing(!text('label'));
          if (!text('label')) return document.getElementById(`${id}-label`)?.focus();
          void run('add', async () =>
            onDone(
              await api<TrackingLink>('POST', '/tracking-links', {
                label: text('label'),
                target_path: text('target_path'),
                ...Object.fromEntries(UTM.map((key) => [key, text(key)])),
              }),
            ),
          );
        }}
      >
        <div className="field">
          <label htmlFor={`${id}-label`}>{t.label}</label>
          <input
            id={`${id}-label`}
            name="label"
            maxLength={LINK_LABEL_MAX}
            autoComplete="off"
            aria-invalid={missing}
            aria-describedby={`${id}-hint ${id}-error`}
            onChange={() => setMissing(false)}
          />
          <p className="sub" id={`${id}-hint`}>
            {t.labelHint}
          </p>
          <p className="err" id={`${id}-error`}>
            {missing && t.labelMissing}
          </p>
        </div>
        <div className="field">
          <label htmlFor={`${id}-target`}>{t.target}</label>
          <select id={`${id}-target`} name="target_path">
            <option value="/">{t.home}</option>
            <option value="/links">{studio.links}</option>
            {posts.length > 0 && (
              <optgroup label={studio.posts}>
                {posts.map((post) => (
                  <option key={post.id} value={`/beitrag/${post.slug}`}>
                    {post.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
        <details className="utm">
          <summary>{t.utm}</summary>
          <p className="sub">{t.utmText}</p>
          {UTM.map((key) => (
            <div className="field" key={key}>
              <label htmlFor={`${id}-${key}`}>{t[key][0]}</label>
              <input
                id={`${id}-${key}`}
                name={key}
                maxLength={UTM_MAX}
                placeholder={t[key][1]}
                autoCapitalize="none"
                autoComplete="off"
              />
            </div>
          ))}
        </details>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.create}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Kurzlinks mit Klicks, Käufen und Umsatz (W-3). */
export function ShortLinks({ first, posts }: { first: Page<TrackingLink>; posts: PostDraft[] }) {
  const { area, studio } = useMessages();
  const t = studio.shortLinks;
  const { say } = useArea();
  const [links, setLinks] = useState(first.items);
  const [cursor, setCursor] = useState(first.next_cursor);
  const [adding, setAdding] = useState(false);
  const [archiving, setArchiving] = useState<TrackingLink | null>(null);
  const { run, pending, error } = useAction();

  const copy = ({ url }: TrackingLink) =>
    navigator.clipboard.writeText(url).then(
      () => say(area.copied),
      () => say(area.copyFailed(url)),
    );
  const place = (path: string) =>
    path === '/'
      ? t.home
      : path === '/links'
        ? studio.links
        : (posts.find((post) => path === `/beitrag/${post.slug}`)?.title ?? path);
  const add = (
    <button type="button" className="btn" onClick={() => setAdding(true)}>
      <Icon name="plus" size={18} />
      {t.add}
    </button>
  );
  return (
    <Shell view="tracking" actions={links.length ? add : undefined}>
      <section className="panel" aria-label={studio.tracking}>
        {links.length ? (
          <ul>
            {links.map((link) => (
              <li className="post-row short-link" key={link.id}>
                <span className="post-info">
                  <strong>{link.label}</strong>
                  <small>
                    {hostOf(link.url)} · {t.leadsTo(place(link.target_path))}
                  </small>
                </span>
                <span className="short-result">
                  <strong>{t.clicks(link.clicks)}</strong>
                  {link.purchases > 0 && (
                    <small>
                      {[
                        t.purchases(link.purchases),
                        ...link.revenue.map((sum) => formatPrice(sum.amount_minor, sum.currency)),
                      ].join(' · ')}
                    </small>
                  )}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.copy(link.label)}
                  onClick={() => void copy(link)}
                >
                  <Icon name="link" size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.archive(link.label)}
                  onClick={() => setArchiving(link)}
                >
                  <Icon name="archive" size={18} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="nothing">
            <p>{t.none}</p>
            {add}
          </div>
        )}
      </section>
      {cursor && (
        <button
          type="button"
          className="btn small more"
          aria-disabled={pending !== null}
          onClick={() =>
            void run('more', async () => {
              const next = await api<Page<TrackingLink>>('GET', `/tracking-links?limit=100&cursor=${cursor}`);
              setLinks([...links, ...next.items]);
              setCursor(next.next_cursor);
            })
          }
        >
          {t.more}
        </button>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      {links.length > 0 && <p className="sub">{t.privacy}</p>}
      {adding && (
        <NewLink
          posts={posts}
          onClose={() => setAdding(false)}
          onDone={(link) => {
            setAdding(false);
            setLinks([link, ...links]);
            void copy(link);
          }}
        />
      )}
      {archiving && (
        <Confirm
          title={t.archiveTitle(archiving.label)}
          text={t.archiveText}
          action={t.archiveAction}
          pending={pending !== null}
          onClose={() => setArchiving(null)}
          onConfirm={() =>
            void run('archive', async () => {
              try {
                await api('DELETE', `/tracking-links/${archiving.id}`);
                setLinks(links.filter((link) => link !== archiving));
                say(t.archived);
              } finally {
                setArchiving(null);
              }
            })
          }
        />
      )}
    </Shell>
  );
}
