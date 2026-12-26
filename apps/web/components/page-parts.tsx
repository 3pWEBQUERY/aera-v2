import { formatLocale } from '@aera/core/translation';
import type { SectionKind } from '@aera/core/page';
import { formatPrice } from '@/lib/money';
import { postDate } from '@/lib/post-time';
import type { Price } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { Icon } from './icons';

/** Sprungziel eines Abschnitts für die Reiter. */
/** Der Shop steht als eigener Abschnitt nach den übrigen Angeboten, gehört im Baukasten aber zu ihnen. */
export type SiteSection = SectionKind | 'shop' | 'recommendations' | 'goal' | 'wishlist';
export const sectionId = (kind: SiteSection) => `abschnitt-${kind}`;

/** Teile, die Bearbeitung und öffentliche Seite gleich zeigen. */
export const TIP_AMOUNTS = [300, 500, 1000];
export const TipAmounts = ({ currency }: { currency?: string }) => (
  <div className="amounts">
    {TIP_AMOUNTS.map((amount) => (
      <span key={amount}>{formatPrice(amount, currency)}</span>
    ))}
  </div>
);
export const TipHead = ({ t }: { t: Messages['page'] }) => (
  <>
    <div className="tip-head">
      <span className="tip-icon">
        <Icon name="heart" size={20} />
      </span>
      <h3>{t.tip}</h3>
    </div>
    <p className="sub">{t.tipText}</p>
  </>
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
  new Intl.DateTimeFormat(formatLocale(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date));

/** Preis in der Währung des Creators, sonst der erste. */
export const priceIn = (prices: Price[], currency: string) =>
  prices.find((p) => p.currency === currency) ?? prices[0];

/** Betrag mit Zeitraum, während einer Aktion daneben der normale Preis und das Ende (E-10). */
export function Amount({ price, t, locale }: { price: Price; t: Messages; locale: Locale }) {
  const { sale, billing_interval: interval } = price;
  const per = interval === 'once' ? t.site.once : interval === 'year' ? t.checkout.per.year : t.page.month;
  const full = formatPrice(price.amount_minor, price.currency);
  if (!sale) {
    return (
      <p className="price-line">
        {price.model === 'pay_what_you_want' && <small>{t.site.from} </small>}
        {full} <small>{per}</small>
      </p>
    );
  }
  // Gespeichert ist Mitternacht nach dem letzten Tag.
  const last = sale.ends_at && postDate(new Date(Date.parse(sale.ends_at) - 1), 'Europe/Zurich', locale);
  return (
    <>
      <p className="price-line">
        {formatPrice(sale.amount_minor, price.currency)}{' '}
        <small>
          {sale.months ? t.sale.for(sale.months) : interval === 'year' ? t.sale.firstYear : per}
          {', '}
          {t.sale.before} <s>{full}</s>
        </small>
      </p>
      <p className="ok-line">
        {last ? t.sale.until(sale.name, last) : sale.name}
        {sale.left !== null && `, ${t.rules.firstLeft(sale.left)}`}
      </p>
    </>
  );
}

/** Preis eines Produkts, bei freier Preiswahl der Mindestpreis. */
export function PriceLine({
  prices,
  currency,
  ...shared
}: {
  prices: Price[];
  currency: string;
  t: Messages;
  locale: Locale;
}) {
  const price = priceIn(prices, currency);
  return price && <Amount price={price} {...shared} />;
}
