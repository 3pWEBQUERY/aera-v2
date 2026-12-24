'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { WishRequest } from '@/lib/types';
import { Confirm } from '../area/sheet';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { amountOf, Answers, RequestTag, useRequestTimes } from './parts';

/** Stand einer Anfrage für den Fan. Bis zur Zusage lässt sie sich zurückziehen. */
export function FanRequest({ request, zone }: { request: WishRequest; zone: string }) {
  const t = useMessages().requests;
  const router = useRouter();
  const { time, deadline } = useRequestTimes(zone);
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState(false);
  const { status, note, creator } = request;
  const by = deadline(request);
  return (
    <div className="member">
      <div className="stack">
        <section className="panel" aria-label={t.fan.from(creator.name)}>
          <div className="inner">
            <div className="between">
              <strong>{t.fan.from(creator.name)}</strong>
              <span role="status">
                <RequestTag request={request} side="fan" />
              </span>
            </div>
            {/* «delivering» sieht nur der Creator. */}
            {status !== 'delivering' && <p>{t.fan.text[status](creator.name)}</p>}
            {note && (
              <div>
                <strong>{t.note}</strong>
                <p className="broadcast-text">{note}</p>
              </div>
            )}
            <p className="err" role="alert">
              {error}
            </p>
            <div className="actions start">
              <a
                className={status === 'delivered' ? 'btn primary' : 'btn'}
                href={`/postfach/${request.conversation_id}`}
              >
                {t.fan.talk}
              </a>
              {status === 'open' && (
                <button type="button" className="btn quiet" onClick={() => setAsking(true)}>
                  {t.fan.cancel}
                </button>
              )}
            </div>
          </div>
        </section>
        <Answers request={request} title={t.answers} />
      </div>
      <section className="panel" aria-label={t.studio.facts}>
        <dl className="pairs">
          {by && (
            <div>
              <dt>{t.studio.state}</dt>
              <dd suppressHydrationWarning>{by}</dd>
            </div>
          )}
          <div>
            <dt>{t.price}</dt>
            <dd>{amountOf(request)}</dd>
          </div>
          <div>
            <dt>{t.ordered}</dt>
            <dd suppressHydrationWarning>{time(request.created_at)}</dd>
          </div>
        </dl>
      </section>
      {asking && (
        <Confirm
          title={t.fan.cancelTitle}
          text={t.fan.cancelText(amountOf(request))}
          action={t.fan.cancel}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            void run('cancel', async () => {
              await api('POST', `/requests/${request.id}/cancel`);
              router.refresh();
            }).then(() => setAsking(false))
          }
        />
      )}
    </div>
  );
}
