'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { titleFrom } from '@aera/core/uploads';
import type { MemberFilter } from '@aera/core/members';
import { formatPrice } from '@/lib/money';
import { postTime } from '@/lib/post-time';
import type { Broadcast } from '@/lib/types';
import { useArea } from '../area/area';
import { Blank } from '../area/sections';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';

export const BROADCASTS = '/studio/rundnachrichten';

/** Beschreibt eine Auswahl in einer Zeile. */
export function useAudience() {
  const { members: t, broadcasts } = useMessages();
  const { data } = useArea();
  return ({ status, tier_id, min_months, at_risk, purchase, product_id, query }: MemberFilter) => {
    const product = data.products.find((x) => x.id === product_id)?.name;
    const parts = [
      status && broadcasts.only[status],
      data.tiers.find((tier) => tier.id === tier_id)?.name,
      min_months && t.fromMonth(min_months),
      at_risk && t.fading,
      purchase && t.purchased[purchase],
      product && t.boughtProduct(product),
      query && broadcasts.named(query),
    ].filter(Boolean);
    return parts.length ? parts.join(', ') : broadcasts.everyone;
  };
}

function StatusTag({ broadcast }: { broadcast: Broadcast }) {
  const t = useMessages().broadcasts;
  const { status, attachments } = broadcast;
  const waits = attachments.some((file) => file.status === 'processing');
  if (status === 'sent') return null;
  return (
    <span className={`tag ${{ scheduled: 'calm', sending: 'calm', failed: 'warn' }[status]}`}>
      {status === 'scheduled' && waits && Date.parse(broadcast.send_at) <= Date.now()
        ? t.preparing
        : t.status[status]}
    </span>
  );
}

/** Rundnachrichten an einen Teil der Follower und Mitglieder (D-5). */
export function Broadcasts({
  broadcasts,
  older,
  paged,
}: {
  broadcasts: Broadcast[];
  older: string | null;
  paged: boolean;
}) {
  const t = useMessages().broadcasts;
  const { data, open, refresh } = useArea();
  const router = useRouter();
  const live = data.creator.status === 'published';
  // Der Worker verschickt jede Minute. Danach stehen hier die Zahlen.
  const moving = broadcasts.some(
    (b) => b.status === 'sending' || (b.status === 'scheduled' && Date.parse(b.send_at) <= Date.now()),
  );
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [moving, refresh]);
  return (
    <Shell
      view="broadcasts"
      actions={
        live &&
        broadcasts.length > 0 && (
          <Link className="btn" href={`${BROADCASTS}/neu`}>
            <Icon name="edit" size={18} />
            {t.create}
          </Link>
        )
      }
    >
      <FeatureOff feature="inbox" />
      <p className="sub">{t.intro}</p>
      {!live &&
        (data.user.team ? (
          <p className="panel nothing">{t.unpublished[0]}</p>
        ) : (
          <Blank text={t.unpublished} onClick={() => open({ kind: 'publish' })} />
        ))}
      {broadcasts.length > 0 ? (
        <section className="panel" aria-label={t.list}>
          <ul>
            {broadcasts.map((broadcast) => (
              <Row key={broadcast.id} broadcast={broadcast} />
            ))}
          </ul>
        </section>
      ) : (
        live && <Blank text={t.none} onClick={() => router.push(`${BROADCASTS}/neu`)} />
      )}
      {(older || paged) && (
        <nav className="pager" aria-label={t.list}>
          {paged && (
            <Link className="btn" href={BROADCASTS}>
              {t.newest}
            </Link>
          )}
          {older && (
            <Link className="btn" href={`${BROADCASTS}?cursor=${older}`}>
              {t.older}
            </Link>
          )}
        </nav>
      )}
    </Shell>
  );
}

function Row({ broadcast }: { broadcast: Broadcast }) {
  const t = useMessages().broadcasts;
  const locale = useLocale();
  const { user } = useArea().data;
  const audience = useAudience();
  const { stats } = broadcast;
  const facts = [
    postTime(broadcast.sent_at ?? broadcast.send_at, user.time_zone, locale),
    broadcast.status === 'sent' ? t.people(stats.recipients) : audience(broadcast.filter),
    broadcast.status === 'sent' && t.read(stats.read),
    stats.sales > 0 &&
      t.sales(stats.sales, formatPrice(stats.revenue!.amount_minor, stats.revenue!.currency)),
  ];
  return (
    <li className="post-row">
      <Link className="post-open" href={`${BROADCASTS}/${broadcast.id}`}>
        <span className="post-info">
          <strong>{broadcast.body ?? t.onlyFiles(broadcast.attachments.length)}</strong>
          <small suppressHydrationWarning>{facts.filter(Boolean).join(' · ')}</small>
        </span>
        <StatusTag broadcast={broadcast} />
      </Link>
    </li>
  );
}

/** Verschickte Rundnachricht mit ihren Zahlen. */
export function BroadcastDetail({ broadcast }: { broadcast: Broadcast }) {
  const { broadcasts: t, studio } = useMessages();
  const locale = useLocale();
  const { data, refresh } = useArea();
  const audience = useAudience();
  const { stats, unlock_price: price, attachments, status } = broadcast;
  const amount = (money: { amount_minor: number; currency: string }) =>
    formatPrice(money.amount_minor, money.currency);
  useEffect(() => {
    if (status !== 'sending') return;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [status, refresh]);
  const facts: [string, React.ReactNode][] = [
    [
      t.fact.sent,
      broadcast.sent_at ? postTime(broadcast.sent_at, data.user.time_zone, locale) : t.status[status],
    ],
    [t.selection, audience(broadcast.filter)],
    [t.fact.recipients, stats.recipients],
    [t.fact.read, stats.read],
    ...(stats.revenue
      ? ([
          [t.fact.sales, stats.sales],
          [t.fact.revenue, amount(stats.revenue)],
        ] as [string, React.ReactNode][])
      : []),
  ];
  return (
    <Shell view="broadcasts" title={t.detail} back={{ href: BROADCASTS, label: studio.broadcasts }}>
      <div className="member">
        <section className="panel" aria-label={t.text}>
          <div className="inner">
            {broadcast.body && <p className="broadcast-text">{broadcast.body}</p>}
            {attachments.length > 0 && (
              <div>
                <strong>
                  {t.files}
                  {price && ` · ${amount(price)}`}
                </strong>
                <ul className="plain-list">
                  {attachments.map((file) => (
                    <li key={file.id}>{titleFrom(file.file_name)}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
        <section className="panel" aria-label={t.facts}>
          <dl className="pairs">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd suppressHydrationWarning>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Shell>
  );
}
