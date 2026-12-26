import { useLayoutEffect, useRef, type RefObject } from 'react';
import { pageLook } from '@/lib/color';
import { formatPrice } from '@/lib/money';
import type { Tier } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { Benefits } from '../page-parts';
import { TierCard, trialLabel } from '../tier-card';
import { useArea } from './area';
import { monthlyPrice } from './offers';
import type { TierPicture } from './tier-image';

export type PreviewTier = Pick<Tier, 'name' | 'benefits' | 'giftable' | 'trial_days' | 'trial_text'> & {
  id?: string;
  amount: number | null;
};

function Content({ tier }: { tier: PreviewTier }) {
  const messages = useMessages();
  const { data } = useArea();
  return (
    <>
      <h3>{tier.name}</h3>
      {tier.amount !== null && (
        <p className="price-line">
          {formatPrice(tier.amount, data.creator.default_currency)} <small>{messages.page.month}</small>
        </p>
      )}
      {tier.trial_days && <p className="ok-line">{trialLabel(tier, messages.trial)}</p>}
      {tier.benefits.length > 0 && <Benefits list={tier.benefits} />}
      <div className="offer-acts">
        {tier.giftable && (
          <span className="btn gift-btn">
            <Icon name="gift" size={20} />
          </span>
        )}
        <span className="bbtn">{messages.page.join}</span>
      </div>
    </>
  );
}

/** Das öffentliche Raster bestimmt Breite und Mindesthöhe, auch wenn eine Nachbarstufe die Reihe streckt. */
export function TierPreview({
  tier,
  picture,
  frame,
}: {
  tier: PreviewTier;
  picture: TierPicture;
  frame: RefObject<HTMLSpanElement | null>;
}) {
  const { data } = useArea();
  const look = pageLook(data.theme);
  const others = data.tiers.filter((t) => t.id !== tier.id && t.status === 'published');
  const slot = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const cell = slot.current!;
    const target = preview.current!;
    const sample = target.parentElement!;
    const measure = () => {
      const { width, height } = cell.getBoundingClientRect();
      const available = sample.getBoundingClientRect().width;
      if (!width || !available) return;
      // Ist der Dialog schmaler als die Karte, beide Achsen im selben Verhältnis verkleinern.
      target.style.zoom = String(Math.min(1, available / width));
      target.style.width = width + 'px';
      target.style.minHeight = height + 'px';
      target.style.setProperty('--tier-pad', getComputedStyle(cell).paddingTop);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(cell);
    observer.observe(sample);
    return () => observer.disconnect();
  }, [others.length, data.theme.layout]);

  const cells = (
    <>
      <div className="offer" ref={slot} />
      {others.map((other) => {
        const top = other.image && other.image_placement === 'top';
        return (
          <div className="offer" key={other.id} data-tier-image={top ? 'top' : undefined}>
            {top && <span className="tier-art" />}
            <Content
              tier={{
                ...other,
                giftable: other.giftable && !other.member_limit,
                amount: monthlyPrice(other, data.creator.default_currency)?.amount_minor ?? null,
              }}
            />
          </div>
        );
      })}
    </>
  );
  return (
    <div aria-hidden="true" className="tier-sample">
      <div className="tier-measure">
        <div {...look}>
          <div className="cp">
            {data.theme.layout === 'split' && <div />}
            <div className="cp-main">
              <div className="offers">
                {others.length < 2 ? (
                  cells
                ) : (
                  <div className="membership-tiers">
                    <div className={others.length > 2 ? 'tier-track sliding' : 'tier-track'}>{cells}</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className={look.className + ' tier-preview'} style={look.style} ref={preview}>
        <TierCard tier={picture} frame={frame}>
          <Content tier={tier} />
        </TierCard>
      </div>
    </div>
  );
}
