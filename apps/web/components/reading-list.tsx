'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { startServiceWorker } from '@/lib/push';
import { syncReadingList } from '@/lib/reading-list';
import type { ReadingItem } from '@/lib/types';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';

const path = (postId: string) => `/library/reading-list/${postId}`;

/** Merkt einen Beitrag für später (F-8). */
export function SavePost({
  postId,
  initial,
  list,
  signIn,
}: {
  postId: string;
  initial: boolean;
  /** Adresse der Leseliste auf der Hauptdomain. */
  list: string;
  /** Adresse der Anmeldung, falls niemand angemeldet ist. */
  signIn: string | null;
}) {
  const t = useMessages().reading;
  const [saved, setSaved] = useState(initial);
  const { run, pending, error } = useAction();
  if (signIn) {
    return (
      <p className="save-post">
        <a className="btn small" href={signIn}>
          <Icon name="bookmark" size={16} />
          {t.add}
        </a>
      </p>
    );
  }
  return (
    <div className="save-post">
      <button
        type="button"
        className="btn small"
        aria-disabled={pending !== null}
        onClick={() =>
          run('save', async () => {
            await api(saved ? 'DELETE' : 'PUT', path(postId));
            setSaved(!saved);
            syncReadingList().catch((err) => console.error(err));
          })
        }
      >
        <Icon name="bookmark" size={16} />
        {saved ? t.drop : t.add}
      </button>
      {saved && <a href={list}>{t.see}</a>}
      <p className="err" role="alert">
        {error}
      </p>
    </div>
  );
}

type DeviceState = 'loading' | 'ready' | 'partly' | 'unsupported';

/** Die eigene Leseliste. Beim Öffnen lädt das Gerät, was noch fehlt. */
export function ReadingList({
  items: initial,
  userId,
}: {
  items: (ReadingItem & { href: string })[];
  userId: string;
}) {
  const t = useMessages().reading;
  const [items, setItems] = useState(initial);
  const [state, setState] = useState<DeviceState>('loading');
  const { run, error } = useAction();
  const heading = useRef<HTMLParagraphElement>(null);

  function sync() {
    startServiceWorker()
      .then(() => syncReadingList(userId))
      .then((complete) => setState(complete === null ? 'unsupported' : complete ? 'ready' : 'partly'))
      .catch((err) => {
        console.error(err);
        setState('partly');
      });
  }
  useEffect(sync, [userId]);

  if (!items.length) {
    return (
      <div className="blank">
        <Icon name="bookmark" size={26} />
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
    <>
      <p className="sub" role="status" tabIndex={-1} ref={heading}>
        {t.state[state]}
      </p>
      <p className="err" role="alert">
        {error}
      </p>
      <ul className="panel reading">
        {items.map((item) => (
          <li key={item.id}>
            <a href={item.href}>
              <span className="art">
                {item.cover ? (
                  <img src={imagePath(item.cover)} alt="" loading="lazy" />
                ) : (
                  <Icon name="writing" size={22} />
                )}
              </span>
              <span>
                <strong>{item.title}</strong>
                <small>{item.creator.name}</small>
              </span>
            </a>
            <button
              type="button"
              className="icon-btn"
              aria-label={t.dropNamed(item.title)}
              onClick={() =>
                run(item.id, async () => {
                  await api('DELETE', path(item.id));
                  setItems((all) => all.filter(({ id }) => id !== item.id));
                  heading.current?.focus();
                  sync();
                })
              }
            >
              <Icon name="close" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
