import type { ForumOffer } from '@/lib/community';
import { formatPrice } from '@/lib/money';
import { BuyButton } from '../checkout/context';
import { Icon } from '../icons';
import { Follow } from '../site';
import type { ForumShared } from './parts';

/** Weg in ein gesperrtes Forum: folgen oder die günstigste passende Stufe. */
export function ForumGate({
  title,
  offer,
  page,
  links,
  signedIn,
  t,
}: Omit<ForumShared, 'locale' | 'zone'> & { title: string; offer: ForumOffer | null }) {
  const f = t.forum;
  const price = offer?.tier?.price;
  return (
    <div className="offer">
      <Icon name="lock" />
      <h2>{title}</h2>
      <p>
        {!offer
          ? f.gate.closed
          : offer.kind === 'follow'
            ? f.gate.follow(page.creator.name)
            : f.gate.tier(offer.tier?.name ?? '')}
      </p>
      {price && (
        <p className="price-line">
          {formatPrice(price.amount_minor, price.currency)} <small>{t.page.month}</small>
        </p>
      )}
      {offer?.kind === 'follow' && <Follow page={page} t={t} links={links} signedIn={signedIn} />}
      {offer?.tier && price && (
        <BuyButton
          item={{ kind: 'tier', id: offer.tier.id, price_id: price.id ?? '', currency: price.currency }}
        >
          {t.page.join}
        </BuyButton>
      )}
    </div>
  );
}
