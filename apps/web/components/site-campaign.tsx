import { imagePath } from '@/lib/images';
import type { CampaignView, PublicPage } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { pageLook } from '@/lib/color';
import { CampaignClock } from './campaign-clock';
import { BuyButton, type BuyItem } from './checkout/context';
import { Icon } from './icons';
import { priceIn, PriceLine } from './page-parts';
import { formatPrice } from '@/lib/money';
import { Back, Foot, type SiteLinks } from './site';
import { WaitlistForm } from './waitlist-form';

/** Aktionsseite: vor dem Start Countdown und Warteliste, danach das Angebot (W-6). */
export function SiteCampaign({
  page,
  campaign,
  signedIn,
  t: messages,
  locale,
  links,
}: {
  page: PublicPage;
  campaign: CampaignView;
  signedIn: boolean;
  t: Messages;
  locale: Locale;
  links: SiteLinks;
}) {
  const t = messages.campaign;
  const { creator } = page;
  const { offer, state } = campaign;
  const path = `/aktion/${campaign.slug}`;
  const monthly = offer?.prices.filter((price) => price.billing_interval !== 'year') ?? [];
  const price = priceIn(monthly.length ? monthly : (offer?.prices ?? []), creator.default_currency);
  const item: BuyItem | null =
    offer && price
      ? offer.kind === 'tier'
        ? { kind: 'tier', id: offer.id, price_id: price.id ?? '', currency: price.currency }
        : { kind: offer.kind, id: offer.id, currency: price.currency }
      : null;
  return (
    <div {...pageLook(page.theme)}>
      <article className="article campaign">
        <Back page={page} t={messages} links={links} signedIn={signedIn} path={path} />
        {campaign.image && <img src={imagePath(campaign.image)} alt={campaign.image.alt ?? ''} />}
        <h1>{campaign.title}</h1>
        {campaign.text && <p className="cp-text">{campaign.text}</p>}
        {state === 'upcoming' && (
          <>
            <CampaignClock title={t.startsIn} at={campaign.starts_at} locale={locale} />
            <WaitlistForm
              handle={creator.handle}
              slug={campaign.slug}
              signedIn={signedIn}
              joined={campaign.on_waitlist}
            />
          </>
        )}
        {state === 'live' && (
          <>
            {campaign.ends_at && <CampaignClock title={t.endsIn} at={campaign.ends_at} locale={locale} />}
            {offer && price && item ? (
              <section className="offer">
                <h2>{offer.name}</h2>
                {offer.kind === 'tier' ? (
                  <p className="price-line">
                    {formatPrice(price.amount_minor, price.currency)}{' '}
                    <small>
                      {messages.checkout.per[price.billing_interval === 'year' ? 'year' : 'month']}
                    </small>
                  </p>
                ) : (
                  <PriceLine prices={offer.prices} currency={creator.default_currency} t={messages} />
                )}
                <div className="cp-act">
                  {offer.kind === 'tier' && creator.membership_tier_id ? (
                    <span className="tag">
                      <Icon name="ok" size={14} /> {messages.errors.already_member}
                    </span>
                  ) : (
                    <BuyButton item={item}>{t.buy[offer.kind]}</BuyButton>
                  )}
                  {offer.path && (
                    <a className="btn" href={links.home + offer.path}>
                      {t.more}
                    </a>
                  )}
                </div>
              </section>
            ) : (
              <section className="offer">
                <h2>{t.soon}</h2>
                <p>{t.soonText}</p>
              </section>
            )}
          </>
        )}
        {state === 'ended' && (
          <section className="offer">
            <h2>{t.over}</h2>
            <p>{t.overText(creator.name)}</p>
            <a className="bbtn" href={links.home}>
              {t.toPage}
            </a>
          </section>
        )}
        <Foot page={page} t={messages} links={links} path={path} />
      </article>
    </div>
  );
}
