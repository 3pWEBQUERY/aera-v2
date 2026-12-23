import type { SectionKind } from '@aera/core/page';
import { formatPrice } from '@/lib/money';
import type { Locale } from '@/messages';
import { Icon } from './icons';

/** Sprungziel eines Abschnitts für die Reiter. */
export const sectionId = (kind: SectionKind) => `abschnitt-${kind}`;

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
