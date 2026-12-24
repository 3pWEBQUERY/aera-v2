import type { SectionKind } from '@aera/core/page';
import { formatPrice } from '@/lib/money';
import type { Price } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { Icon } from './icons';

/** Sprungziel eines Abschnitts für die Reiter. */
/** Der Shop steht als eigener Abschnitt nach den übrigen Angeboten, gehört im Baukasten aber zu ihnen. */
export type SiteSection = SectionKind | 'shop' | 'recommendations';
export const sectionId = (kind: SiteSection) => `abschnitt-${kind}`;

/** Teile, die Bearbeitung und öffentliche Seite gleich zeigen. */
export const TipAmounts = ({ currency }: { currency?: string }) => (
  <div className="amounts">
    {[300, 500, 1000].map((amount) => (
      <span key={amount}>{formatPrice(amount, currency)}</span>
    ))}
  </div>
);
export const Benefits = ({ list }: { list: string[] }) => (
  <ul className="benefits">
    {list.map((benefit, i) => (
      <li key={i}>
        <Icon name="ok" size={16} />
        {benefit}
      </li>
    ))}
  </ul>
);

export const eventDate = (date: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'de' ? 'de-CH' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date));

/** Preis eines Produkts, bei freier Preiswahl der Mindestpreis. */
/** Preis in der Währung des Creators, sonst der erste. */
export const priceIn = (prices: Price[], currency: string) =>
  prices.find((p) => p.currency === currency) ?? prices[0];

export function PriceLine({ prices, currency, t }: { prices: Price[]; currency: string; t: Messages }) {
  const price = priceIn(prices, currency);
  return (
    price && (
      <p className="price-line">
        {price.model === 'pay_what_you_want' && <small>{t.site.from} </small>}
        {formatPrice(price.amount_minor, price.currency)} <small>{t.site.once}</small>
      </p>
    )
  );
}
