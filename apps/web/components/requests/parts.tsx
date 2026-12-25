'use client';
import Link from 'next/link';
import { formatPrice } from '@/lib/money';
import { postTime } from '@/lib/post-time';
import type { WishRequest } from '@/lib/types';
import { CreatorFace } from '../creator-face';
import { useLocale, useMessages } from '../i18n';

const TONES: Record<WishRequest['status'], string> = {
  open: 'plan',
  accepted: 'plan',
  delivering: 'calm',
  delivered: 'calm',
  declined: 'calm',
  canceled: 'calm',
  expired: 'warn',
  refunded: 'calm',
};
export const amountOf = ({ price }: WishRequest) => formatPrice(price.amount_minor, price.currency);

/** Fristen und Zeiten einer Anfrage. */
export function useRequestTimes(zone: string) {
  const t = useMessages().requests;
  const locale = useLocale();
  const time = (at: string) => postTime(at, zone, locale);
  return {
    time,
    /** Die Frist, die als Nächstes zählt. */
    deadline: ({ status, decide_by, due_at }: WishRequest) =>
      status === 'open' && decide_by
        ? t.decideBy(time(decide_by))
        : status === 'accepted' && due_at
          ? t.dueBy(time(due_at))
          : null,
  };
}

export function RequestTag({ request, side }: { request: WishRequest; side: 'fan' | 'creator' }) {
  const t = useMessages().requests;
  const names = side === 'fan' ? t.status : t.studio.status;
  return <span className={`tag ${TONES[request.status]}`}>{names[request.status]}</span>;
}

export function RequestRows({
  requests,
  side,
  zone,
  label,
}: {
  requests: WishRequest[];
  side: 'fan' | 'creator';
  zone: string;
  label: string;
}) {
  const t = useMessages().requests;
  const { time, deadline } = useRequestTimes(zone);
  return (
    <section className="panel" aria-label={label}>
      <ul>
        {requests.map((request) => {
          const { id, creator, fan } = request;
          const who = side === 'fan' ? t.fan.from(creator.name) : (fan?.display_name ?? t.studio.unnamed);
          const facts = [
            who,
            amountOf(request),
            deadline(request) ?? time(request.closed_at ?? request.created_at),
          ];
          return (
            <li className="post-row" key={id}>
              <Link
                className="post-open"
                href={side === 'fan' ? `/anfragen/${id}` : `/studio/anfragen/${id}`}
              >
                {side === 'fan' && <CreatorFace creator={creator} />}
                <span className="post-info">
                  <strong>{request.title}</strong>
                  <small suppressHydrationWarning>{facts.join(' · ')}</small>
                </span>
                <RequestTag request={request} side={side} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Offene Anfragen zuerst, darunter die erledigten. */
export function RequestLists({
  open,
  done,
  paged,
  older,
  side,
  zone,
  path,
}: {
  open: WishRequest[];
  done: WishRequest[];
  /** Es sind ältere erledigte zu sehen. */
  paged: boolean;
  older: string | null;
  side: 'fan' | 'creator';
  zone: string;
  path: string;
}) {
  const t = useMessages().requests;
  return (
    <>
      {!paged && (
        <section className="group" aria-labelledby="requests-open">
          <h2 id="requests-open">{t.open}</h2>
          {open.length ? (
            <RequestRows requests={open} side={side} zone={zone} label={t.open} />
          ) : (
            <p className="sub">{t.studio.noneOpen}</p>
          )}
        </section>
      )}
      {done.length > 0 && (
        <section className="group" aria-labelledby="requests-done">
          <h2 id="requests-done">{t.done}</h2>
          <RequestRows requests={done} side={side} zone={zone} label={t.done} />
        </section>
      )}
      {(older || paged) && (
        <nav className="pager" aria-label={t.done}>
          {paged && (
            <Link className="btn" href={path}>
              {t.newest}
            </Link>
          )}
          {older && (
            <Link className="btn" href={`${path}?cursor=${encodeURIComponent(older)}`}>
              {t.older}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

/** Antworten des Fans. Links kommen von Fremden und verraten darum nicht, woher der Besuch kommt. */
export function Answers({ request, title }: { request: WishRequest; title: string }) {
  const t = useMessages().requests;
  return (
    <section className="panel" aria-labelledby="request-answers">
      <header>
        <h2 id="request-answers">{title}</h2>
      </header>
      {request.answers.length ? (
        <dl className="pairs told">
          {request.answers.map(({ label, type, value }, i) => (
            <div key={i}>
              <dt>{label}</dt>
              <dd>
                {type === 'link' ? (
                  <a href={value} target="_blank" rel="noopener noreferrer nofollow">
                    {value}
                  </a>
                ) : (
                  value
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="inner sub">{t.noAnswers}</p>
      )}
    </section>
  );
}
