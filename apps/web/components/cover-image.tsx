import { coverStyle } from '@/lib/cover-crop';
import { imagePath } from '@/lib/images';
import type { ApiImage } from '@/lib/types';

export function CoverImage({ image, lazy }: { image: ApiImage; lazy?: boolean }) {
  return (
    <img src={imagePath(image)} alt="" loading={lazy ? 'lazy' : undefined} style={coverStyle(image.crop)} />
  );
}
