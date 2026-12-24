'use client';
import { imagePath } from '@/lib/images';
import type { ApiImage, Price } from '@/lib/types';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { PriceLine } from '../page-parts';

/** Produkt oder Bundle als Zeile. Ein Klick irgendwo darauf öffnet den Editor. */
export function OfferRow({
  item,
  icon,
  action,
  tag,
  onClick,
  children,
}: {
  item: { name: string; description: string | null; cover: ApiImage | null; prices: Price[] };
  /** Steht dort, wo ein Bild fehlt. */
  icon: IconName;
  action: string;
  /** Nur, wenn es nicht im Shop steht. */
  tag: string | null;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const messages = useMessages();
  const locale = useLocale();
  const { data } = useArea();
  return (
    <li className="offer-row opens-all">
      <span className="art">
        {item.cover ? <img src={imagePath(item.cover)} alt="" /> : <Icon name={icon} size={22} />}
      </span>
      <div className="offer-info">
        <div className="tier-name">
          <h3>{item.name}</h3>
          {tag && <span className="tag warn">{tag}</span>}
        </div>
        {item.description && <p className="sub">{item.description}</p>}
        {children}
      </div>
      <div className="offer-price">
        <PriceLine
          prices={item.prices}
          currency={data.creator.default_currency}
          t={messages}
          locale={locale}
        />
      </div>
      <button type="button" className="opener" aria-label={`${item.name}: ${action}`} onClick={onClick}>
        <Icon name="edit" size={18} />
      </button>
    </li>
  );
}
