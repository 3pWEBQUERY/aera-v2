'use client';
import { formatLocale } from '@aera/core/translation';
import { hostOf } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { Money, Referral } from '@/lib/types';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Shell } from './shell';

const sums = (list: Money[]) => list.map((sum) => formatPrice(sum.amount_minor, sum.currency)).join(' · ');

/** Creator wirbt Creator (W-2). */
export function Referrals({ referral }: { referral: Referral }) {
  const { area, studio } = useMessages();
  const locale = useLocale();
  const t = studio.referrals;
  const { say } = useArea();
  const day = (at: string) =>
    new Intl.DateTimeFormat(formatLocale(locale), { dateStyle: 'long' }).format(new Date(at));
  return (
    <Shell view="referral">
      <section className="panel" aria-labelledby="referral-link">
        <header>
          <h2 id="referral-link">{t.title}</h2>
          <p className="sub">{t.text(referral.share_bps / 100)}</p>
        </header>
        <div className="inner between">
          <strong className="wrap">{hostOf(referral.url)}</strong>
          <button
            type="button"
            className="btn"
            onClick={() =>
              navigator.clipboard.writeText(referral.url).then(
                () => say(area.copied),
                () => say(area.copyFailed(referral.url)),
              )
            }
          >
            <Icon name="copy" size={18} />
            {area.copy}
          </button>
        </div>
      </section>
      <section className="panel" aria-labelledby="referral-list">
        <header className="between">
          <h2 id="referral-list">{t.list}</h2>
          {referral.earned.length > 0 && <strong>{t.earned(sums(referral.earned))}</strong>}
        </header>
        {referral.conversions.length ? (
          <ul>
            {referral.conversions.map((row, i) => (
              <li className="post-row short-link" key={i}>
                <span className="post-info">
                  <strong>{row.creator_name ?? t.unpublished}</strong>
                  <small>
                    {Date.parse(row.ends_at) > Date.now()
                      ? t.until(day(row.ends_at))
                      : t.ended(day(row.ends_at))}
                  </small>
                </span>
                {row.earned.length > 0 && <strong>{sums(row.earned)}</strong>}
              </li>
            ))}
          </ul>
        ) : (
          <div className="nothing">
            <p>{t.none}</p>
          </div>
        )}
      </section>
      <p className="sub">{t.terms}</p>
    </Shell>
  );
}
