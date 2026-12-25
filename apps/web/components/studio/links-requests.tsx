'use client';
import { formatLocale } from '@aera/core/translation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { LinkRequest, LinkRequests } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';

/** Anfragen aus den Kontaktformularen. Wer sie ansieht, hat sie gelesen und bekommt wieder E-Mails zu neuen. */
export function LinkRequestList({
  list,
  onChange,
}: {
  list: LinkRequests;
  onChange: (change: (now: LinkRequests) => LinkRequests) => void;
}) {
  const messages = useMessages();
  const t = messages.linkStudio.requests;
  const locale = useLocale();
  const { data, say } = useArea();
  const { run, pending, error } = useAction();
  const [deleting, setDeleting] = useState<LinkRequest | null>(null);
  const box = useRef<HTMLUListElement>(null);
  const { items, next_cursor, unread } = list;
  const date = new Intl.DateTimeFormat(formatLocale(locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: data.user.time_zone,
  });
  const change = useRef(onChange);
  change.current = onChange;
  useEffect(() => {
    if (!unread) return;
    // Die Punkte bei den neuen bleiben bis zum nächsten Besuch stehen, nur die Zahl am Reiter geht weg.
    api('POST', '/link-page/requests/read').then(
      () => change.current((now) => ({ ...now, unread: 0 })),
      () => {},
    );
  }, [unread]);

  return (
    <div className="requests">
      <p className="sub">{t.text}</p>
      {!items.length && <p>{t.none}</p>}
      <ul className="blocks" ref={box} tabIndex={-1} aria-label={t.title}>
        {items.map((item) => (
          <li key={item.id} className="block request">
            <div className="between">
              <span>
                <strong>{item.name}</strong>
                <small>
                  {item.form_title} · {date.format(new Date(item.created_at))}
                </small>
              </span>
              {!item.read_at && <span className="tag plan">{t.fresh}</span>}
            </div>
            {item.message && <p className="request-text">{item.message}</p>}
            {item.answers.length > 0 && (
              <dl>
                {item.answers.map(({ question, answer }, i) => (
                  <div key={i}>
                    <dt>{question}</dt>
                    <dd>{answer}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="request-foot">
              <a
                className="btn small primary"
                href={`mailto:${encodeURIComponent(item.email)}?subject=${encodeURIComponent(`Re: ${item.form_title}`)}`}
              >
                {t.answer}
              </a>
              <span className="sub">{item.email}</span>
              {item.phone && <a href={`tel:${item.phone.replace(/[^\d+]/g, '')}`}>{item.phone}</a>}
              <button
                type="button"
                className="icon-btn"
                aria-label={t.remove(item.name)}
                onClick={() => setDeleting(item)}
              >
                <Icon name="trash" size={18} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="err" role="alert">
        {error}
      </p>
      {next_cursor && (
        <button
          type="button"
          className="btn"
          aria-disabled={pending !== null}
          onClick={() =>
            run('more', async () => {
              const more = await api<LinkRequests>('GET', `/link-page/requests?cursor=${next_cursor}`);
              onChange((now) => ({ ...more, unread: now.unread, items: [...now.items, ...more.items] }));
            })
          }
        >
          {t.more}
        </button>
      )}
      {deleting && (
        <Confirm
          title={t.removeTitle}
          text={t.removeText(deleting.name)}
          action={messages.linkStudio.requests.removeAction}
          pending={pending !== null}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            void run('delete', async () => {
              await api('DELETE', `/link-page/requests/${deleting.id}`);
              onChange((now) => ({ ...now, items: now.items.filter((item) => item.id !== deleting.id) }));
              say(t.removed);
              box.current?.focus();
            }).then(() => setDeleting(null))
          }
        />
      )}
    </div>
  );
}
