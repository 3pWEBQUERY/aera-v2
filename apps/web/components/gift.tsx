'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { postDate } from '@/lib/post-time';
import type { Gift } from '@/lib/types';
import { initials } from './creator-page';
import { useLocale, useMessages } from './i18n';
import { useAction } from './use-action';

/** Eine geschenkte Mitgliedschaft ansehen und einlösen (E-10). */
export function GiftCard({
  first,
  signIn,
  page,
  zone,
}: {
  first: Gift;
  /** Fehlt, wenn schon jemand angemeldet ist. */
  signIn: string | null;
  /** Seite des Creators. */
  page: string;
  zone: string;
}) {
  const { gifts: t, rules } = useMessages();
  const locale = useLocale();
  const router = useRouter();
  const [gift, setGift] = useState(first);
  const { run, pending, error } = useAction();
  const { creator, status, mine } = gift;
  const post = gift.kind === 'post';
  const open = status === 'open';
  const day = (at: string) => postDate(at, zone, locale);
  const lost = !open && !mine;
  return (
    <section className="panel">
      <div className="inner follow">
        <span className="face">
          {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
        </span>
        <div role="status">
          <h1>
            {lost
              ? t[status === 'redeemed' ? 'redeemed' : 'unavailable']
              : mine
                ? t.done
                : gift.months
                  ? t.headline(t.month(gift.months), creator.name)
                  : t.postHeadline(creator.name)}
          </h1>
          <p className="sub">
            {lost
              ? t[status === 'redeemed' ? 'redeemedText' : 'unavailableText']
              : gift.starts_at && gift.ends_at
                ? new Date(gift.starts_at) > new Date()
                  ? t.later(day(gift.starts_at), day(gift.ends_at))
                  : t.until(day(gift.ends_at))
                : post
                  ? mine
                    ? t.postDone
                    : `${t.postText}${gift.access_hours ? ` ${rules.rentFor(rules.hours[gift.access_hours])}.` : ''}`
                  : t.text}
          </p>
        </div>
        {!lost && (
          <div className="note invited-tier">
            <strong>{gift.name}</strong>
            {gift.benefits.length > 0 && (
              <ul className="facts">
                {gift.benefits.map((benefit) => (
                  <li key={benefit}>{benefit}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {open && (gift.message || gift.sender_name) && (
          <figure className="gift-words">
            {gift.message && <blockquote>{gift.message}</blockquote>}
            {gift.sender_name && <figcaption className="sub">{t.from(gift.sender_name)}</figcaption>}
          </figure>
        )}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions start">
          {open ? (
            signIn ? (
              <a className="btn primary" href={signIn}>
                {t.signIn}
              </a>
            ) : (
              <button
                type="button"
                className="btn primary"
                aria-disabled={pending !== null}
                onClick={() =>
                  void run('redeem', async () => {
                    setGift(await api<Gift>('POST', `/gifts/${gift.code}/redeem`));
                    router.refresh();
                  })
                }
              >
                {t.redeem}
              </button>
            )
          ) : (
            <a className="btn primary" href={mine && gift.target_path ? page + gift.target_path : page}>
              {mine && post ? t.toPost : t.toPage(creator.name)}
            </a>
          )}
        </div>
        {open && signIn && <p className="sub">{t.signInHint}</p>}
      </div>
    </section>
  );
}
