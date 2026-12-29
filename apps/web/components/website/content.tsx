import type { CSSProperties, ReactNode } from 'react';
import type { Block } from '@aera/core/website';
import { MembershipTiers } from '../membership-tiers';
import { Slider } from './slider';
import styles from './slider.module.css';

type Layout = Pick<
  Block,
  'view' | 'cols' | 'ratio' | 'autoplaySeconds' | 'sliderNav' | 'sliderRadius' | 'sliderSize'
>;

/** Ohne Layoutvorgabe bleibt die bisherige Liste der jeweiligen Ovateo-Seite erhalten. */
export function ContentList({
  layout,
  label,
  className,
  children,
  as: Tag = 'div',
}: {
  layout?: Layout;
  label: string;
  className?: string;
  children: ReactNode;
  as?: 'div' | 'ul';
}) {
  if (!layout?.view) return <Tag className={className}>{children}</Tag>;
  const { view, cols, ratio } = layout;
  if (view === 'slider')
    return (
      <Slider
        label={label}
        cols={cols}
        ratio={ratio}
        autoplaySeconds={layout.autoplaySeconds}
        sliderNav={layout.sliderNav}
        sliderRadius={layout.sliderRadius}
        sliderSize={layout.sliderSize}
        className={className}
        as={Tag}
      >
        {children}
      </Slider>
    );
  return (
    <Tag
      className={['ow-grid', view, ratio ?? 'wideimg', className].filter(Boolean).join(' ')}
      style={{ '--columns': view === 'grid' ? (cols ?? 2) : 1 } as CSSProperties}
    >
      {children}
    </Tag>
  );
}

type Offer = { id: string; content: ReactNode };
export type WebsiteOffers = { memberships: Offer[]; other: Offer[] };

type OfferLayout = Layout & Pick<Block, 'offers' | 'order' | 'chosen' | 'limit'>;

export function offerItems(offers: WebsiteOffers, block?: OfferLayout) {
  if (block?.order === 'manual') {
    const tiers = new Map(offers.memberships.map((item) => ['tier:' + item.id, item]));
    return (block.chosen ?? []).flatMap((key) => tiers.get(key) ?? []);
  }
  const items =
    block?.offers === 'memberships'
      ? offers.memberships
      : block?.offers === 'other'
        ? offers.other
        : [...offers.memberships, ...offers.other];
  return block?.view === 'slider' && block.limit ? items.slice(0, block.limit) : items;
}

export function WebsiteOffersList({
  offers,
  layout,
  label,
  preview,
  classic,
}: {
  offers: WebsiteOffers;
  layout?: OfferLayout;
  label: string;
  preview?: boolean;
  classic?: boolean;
}) {
  const items = offerItems(offers, layout);
  if (!items.length && !classic) return preview ? <p>Keine sichtbaren Angebote für diese Auswahl.</p> : null;
  // Nur die einzelnen Aktionen in der Vorschau sperren. Die Navigation bleibt bedienbar.
  const card = ({ id, content }: Offer) => (
    <div key={id} className={`ow-offer ${styles.tile}`} inert={preview}>
      {content}
    </div>
  );
  if (!layout?.view && layout?.order !== 'manual') {
    const tiers = layout?.offers === 'other' ? [] : offers.memberships;
    return (
      <div className="offers">
        {!classic && tiers.length > 3 ? (
          <Slider
            label={label}
            cols={3}
            sliderRadius={layout?.sliderRadius}
            sliderSize={layout?.sliderSize}
            className="ow-plans"
          >
            {tiers.map(card)}
          </Slider>
        ) : (
          <MembershipTiers>{tiers.map((item) => (classic ? item.content : card(item)))}</MembershipTiers>
        )}
        {layout?.offers !== 'memberships' &&
          offers.other.map((item) => (classic ? item.content : card(item)))}
      </div>
    );
  }
  return (
    <ContentList layout={{ ...layout, view: layout?.view ?? 'grid' }} className="ow-plans" label={label}>
      {items.map(card)}
    </ContentList>
  );
}
