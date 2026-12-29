'use client';

import type { Website } from '@aera/core/website';
import { mediaPath } from '@/lib/images';
import type { PublicPage, Tier } from '@/lib/types';
import { BuyButton } from '../checkout/context';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import styles from './gift-spotlight.module.css';

export function canGift(tier: Tier) {
  return (
    tier.status === 'published' &&
    tier.giftable &&
    tier.member_limit === null &&
    tier.prices.some((p) => p.billing_interval === 'month')
  );
}

export function GiftSpotlight({
  page,
  site = page.website?.site,
  preview,
}: {
  page: Pick<PublicPage, 'creator' | 'tiers' | 'website'>;
  site?: Website;
  preview?: boolean;
}) {
  const t = useMessages();
  const gift = site?.article?.gift;
  if (gift?.visible === false) return null;
  // Eine fest gewählte, inzwischen entfernte Stufe nie durch eine andere ersetzen.
  const tier = page.tiers.find((item) => (!gift?.tier || item.id === gift.tier) && canGift(item));
  if (!tier) return null;
  const currencies = tier.prices.filter((p) => p.billing_interval === 'month').map((p) => p.currency);
  const currency = currencies.find((c) => c === page.creator.default_currency) ?? currencies[0]!;
  const months = gift?.months ?? 3;
  const cover = tier.image ?? page.creator.cover;
  const image = gift?.image
    ? mediaPath(gift.image)
    : page.creator.handle.toLowerCase() === 'gamex'
      ? '/images/gamex-gift.webp'
      : cover && mediaPath(cover.media_id);
  return (
    <BuyButton
      preview={preview}
      className={styles.card}
      item={{ kind: 'gift', id: tier.id, currency, currencies, months }}
    >
      <span className={styles.copy}>
        <Icon name="gift" size={21} />
        <span>
          {gift?.text?.trim() || t.gifts.giveTier(t.shop.membership)}
          <small>
            {tier.name} · {t.gifts.month(months)}
          </small>
        </span>
        <span className={styles.arrow}>
          <Icon name="right" size={16} />
        </span>
      </span>
      {gift?.showImage !== false && image && <img src={image} alt="" loading="lazy" />}
    </BuyButton>
  );
}
