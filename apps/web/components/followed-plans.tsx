import { creatorUrl } from '@aera/core/page';
import Link from 'next/link';
import { BUY_PARAM, writeItem } from '@/lib/buy-link';
import { stripeKey, webOrigin } from '@/lib/config';
import { getLocale, getMessages, serverApi } from '@/lib/server';
import type { LibraryCreator, PublicPage } from '@/lib/types';
import { CreatorFace } from './creator-face';
import { Icon } from './icons';
import { MembershipTiers } from './membership-tiers';
import { Amount, Benefits } from './page-parts';
import { TierCard, trialLabel } from './tier-card';

// Nur die sichtbaren Creator laden. Preise, Aktionen und Freigaben kommen von ihrer öffentlichen Seite.
const PER_PAGE = 6;
export async function FollowedPlans({ creators, page }: { creators: LibraryCreator[]; page: number }) {
  const pages = Math.ceil(creators.length / PER_PAGE);
  const current = Number.isSafeInteger(page) && page > 0 ? Math.min(page, pages) : 1;
  const shown = creators.slice((current - 1) * PER_PAGE, current * PER_PAGE);
  const [t, locale] = await Promise.all([getMessages(), getLocale()]);
  const offers = await Promise.allSettled(
    shown.map((c) =>
      c.online && !c.membership
        ? serverApi<PublicPage>(`/creators/${c.handle}?locale=${locale}`, 'null')
        : null,
    ),
  );
  const labels = t.memberships;
  const href = (n: number) => `/mitgliedschaften?seite=${n}#gefolgt`;
  return (
    <div className="followed-plans" id="gefolgt">
      {shown.map((creator, i) => {
        const home = creatorUrl(webOrigin(), creator.handle);
        const offer = offers[i];
        const data = offer?.status === 'fulfilled' ? offer.value : null;
        const tiers =
          data && data.creator.id === creator.id && !data.creator.membership_tier_id ? data.tiers : [];
        return (
          <article key={creator.id} className="panel following-plan" aria-label={creator.name}>
            <div className="person">
              <CreatorFace creator={creator} />
              <div>
                <h2>{creator.name}</h2>
                <span className="tag calm">
                  <Icon name="ok" size={14} />
                  {creator.membership ?? labels.free}
                </span>
              </div>
              {creator.online ? (
                <a className="btn small" aria-label={t.library.toPage} href={home}>
                  <span>{t.library.toPage}</span>
                  <Icon name="external" size={16} />
                </a>
              ) : (
                <small>{t.library.offline}</small>
              )}
            </div>
            {offer?.status === 'rejected' && <p className="inner sub">{labels.unavailable}</p>}
            {tiers.length > 0 && (
              <div className="plan-options">
                <h3>{labels.plans}</h3>
                <div className="offers">
                  <MembershipTiers>
                    {tiers.map((tier) => {
                      const monthly = tier.prices.filter((p) => p.billing_interval === 'month');
                      const price =
                        monthly.find((p) => p.currency === data?.creator.default_currency) ?? monthly[0];
                      const trial = trialLabel(tier, t.trial);
                      return (
                        <TierCard tier={tier} key={tier.id}>
                          <div className="plan-price">
                            <h4>{tier.name}</h4>
                            {price && <Amount price={price} t={t} locale={locale} />}
                            {trial && <p className="ok-line">{trial}</p>}
                          </div>
                          <Benefits list={tier.benefits} />
                          {tier.seats_left === 0 ? (
                            <span className="tag calm">{labels.full}</span>
                          ) : price?.id && stripeKey() ? (
                            <a
                              className="btn primary small"
                              aria-label={`${t.page.join}: ${tier.name}`}
                              href={`${home}?${BUY_PARAM}=${writeItem({ kind: 'tier', id: tier.id, price_id: price.id, currency: price.currency })}`}
                            >
                              {t.page.join}
                            </a>
                          ) : null}
                        </TierCard>
                      );
                    })}
                  </MembershipTiers>
                </div>
              </div>
            )}
          </article>
        );
      })}
      {pages > 1 && (
        <nav className="pager" aria-label={t.library.creators}>
          {current > 1 && (
            <Link className="btn small" href={href(current - 1)}>
              {labels.previous}
            </Link>
          )}
          {current < pages && (
            <Link className="btn small" href={href(current + 1)}>
              {labels.more}
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
