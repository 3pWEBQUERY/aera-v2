'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { FanReferral } from '@/lib/types';
import { initials } from './creator-page';
import { useMessages } from './i18n';
import { Icon } from './icons';

/** Persönliche Links und was sie gebracht haben (W-4). */
export function FanReferrals({ items }: { items: FanReferral[] }) {
  const t = useMessages().fanReferrals;
  const [toast, setToast] = useState('');
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  if (!items.length)
    return (
      <section className="panel nothing">
        <h2>{t.none}</h2>
        <p>{t.noneText}</p>
        <Link className="btn" href="/entdecken">
          {t.discover}
        </Link>
      </section>
    );
  const rewardOf = ({ reward_kind, credit }: FanReferral) =>
    reward_kind === 'credit' && credit
      ? t.reward.credit(formatPrice(credit.amount_minor, credit.currency))
      : reward_kind === 'free_month'
        ? t.reward.free_month
        : t.closed;
  return (
    <>
      <p className="sub">{t.text}</p>
      <ul className="panel">
        {items.map((item) => {
          const { creator, url } = item;
          const facts = [
            item.balance.length > 0 &&
              t.balance(item.balance.map((sum) => formatPrice(sum.amount_minor, sum.currency)).join(' · ')),
            item.waiting_count > item.held_months && t.waiting(item.waiting_count - item.held_months),
            item.rewarded_count > 0 && t.rewarded(item.rewarded_count),
          ].filter(Boolean);
          return (
            <li className="post-row refer-row" key={creator.handle}>
              <span className="face" aria-hidden="true">
                {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
              </span>
              <span className="post-info">
                <strong>{creator.name}</strong>
                <small>{rewardOf(item)}</small>
                {facts.length > 0 && <small className="refer-facts">{facts.join(' · ')}</small>}
                {item.held_months > 0 && <small>{t.held(item.held_months)}</small>}
              </span>
              {url && (
                <button
                  type="button"
                  className="btn small"
                  aria-label={`${t.copyShort}: ${creator.name}`}
                  onClick={() =>
                    navigator.clipboard.writeText(url).then(
                      () => setToast(t.copied),
                      () => setToast(t.copyFailed(url)),
                    )
                  }
                >
                  <Icon name="copy" size={16} />
                  {t.copyShort}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="sub">{t.terms}</p>
      <div className="toast" role="status">
        {toast}
      </div>
    </>
  );
}
