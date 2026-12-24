'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { activityText } from '@/lib/activity';
import { formatPrice } from '@/lib/money';
import { postDate, shortAgo } from '@/lib/post-time';
import { mayOpen } from '@/lib/team';
import type { StudioActivity } from '@/lib/types';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Face } from './member-parts';
import { Shell } from './shell';

/** Der Server kennt nur das Datum; «vor 4 Min.» setzt der Browser ein, sonst passte beides nicht zusammen. */
function Ago({ at }: { at: string }) {
  const { user } = useArea().data;
  const locale = useLocale();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, []);
  const date = postDate(at, user.time_zone, locale);
  return (
    <time dateTime={at} title={date}>
      {shortAgo(at, user.time_zone, locale, now ?? Infinity)}
    </time>
  );
}

/** Zeilen wie «Lea hat dir Trinkgeld gegeben». Jede führt dorthin, wo sich etwas dazu tun lässt. */
export function ActivityRows({ items }: { items: StudioActivity[] }) {
  const t = useMessages().studio.board;
  const { user } = useArea().data;
  const target = ({ kind, user_id, conversation_id }: StudioActivity) => {
    const place = {
      message: `/studio/postfach/${conversation_id}`,
      paid_message: '/studio/postfach?filter=paid',
      request: '/studio/anfragen',
      booking: '/studio/calls',
      group_session: '/studio/calls/gruppen',
      question: '/studio/forum',
      comment: '/studio/kommentare',
    }[kind as string];
    return [place, `/studio/mitglieder/${user_id}`, '/studio/einnahmen'].find(
      (path) => path && mayOpen(user, path.split('?')[0]!),
    )!;
  };
  if (!items.length) return <p className="happening-none">{t.noActivity}</p>;
  return (
    <ul className="happening-list">
      {items.map((item) => (
        <li key={`${item.kind} ${item.id}`}>
          <Link className="happening" href={target(item)}>
            <Face name={item.fan_name} image={item.fan_avatar} />
            <span className="happening-body">
              <span className="happening-top">
                <strong>{item.fan_name || t.someone}</strong>
                <small>
                  <Ago at={item.at} />
                </small>
              </span>
              <span className="happening-text">{activityText(t.did, item)}</span>
            </span>
            {item.amount ? (
              <span className="happening-end">
                +&nbsp;{formatPrice(item.amount.amount_minor, item.amount.currency)}
              </span>
            ) : item.needs_reply ? (
              <span className="happening-end reply">{t.reply}</span>
            ) : (
              <Icon name="right" size={16} />
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ActivityPage({
  items,
  older,
  paged,
}: {
  items: StudioActivity[];
  older: string | null;
  paged: boolean;
}) {
  const { studio: t } = useMessages();
  return (
    <Shell view="start" title={t.board.activity} back={{ href: '/studio', label: t.start }}>
      <section className="panel happening-page" aria-label={t.board.activity}>
        <ActivityRows items={items} />
      </section>
      {(older || paged) && (
        <nav className="pager" aria-label={t.board.activity}>
          {paged && (
            <Link className="btn" href="/studio/aktivitaet">
              {t.board.newest}
            </Link>
          )}
          {older && (
            <Link className="btn" href={`/studio/aktivitaet?cursor=${encodeURIComponent(older)}`}>
              {t.board.older}
            </Link>
          )}
        </nav>
      )}
    </Shell>
  );
}
