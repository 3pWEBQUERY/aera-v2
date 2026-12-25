import { imagePath } from '@/lib/images';
import type { CreatorRef } from '@/lib/types';
import { initials } from './creator-page';

export function CreatorFace({ creator }: { creator: CreatorRef }) {
  return (
    <span className="face" aria-hidden="true">
      {creator.avatar ? (
        <img src={imagePath(creator.avatar)} alt="" loading="lazy" />
      ) : (
        initials(creator.name)
      )}
    </span>
  );
}
