import type { ReactNode, RefObject } from 'react';
import { coverStyle } from '@/lib/cover-crop';
import { mediaPath } from '@/lib/images';
import type { ApiImage, Tier } from '@/lib/types';
import type { Messages } from '@/messages';

export function trialLabel(tier: Pick<Tier, 'trial_days' | 'trial_text'>, t: Messages['trial']) {
  return tier.trial_days ? tier.trial_text?.trim() || t.offer(tier.trial_days) : null;
}

/** Der Editor misst dieselbe Bildfläche, die auch auf der öffentlichen Karte erscheint. */
export function TierCard({
  tier,
  frame,
  className = 'offer',
  children,
}: {
  tier: Pick<Tier, 'image_placement'> & { image: Pick<ApiImage, 'media_id' | 'crop'> | null };
  frame?: RefObject<HTMLSpanElement | null>;
  className?: string;
  children: ReactNode;
}) {
  const { image, image_placement } = tier;
  return (
    <div className={className} data-tier-image={image ? image_placement : undefined}>
      {image && (
        <span className="tier-art" ref={frame}>
          <img src={mediaPath(image.media_id)} alt="" draggable={false} style={coverStyle(image.crop)} />
        </span>
      )}
      {children}
    </div>
  );
}
