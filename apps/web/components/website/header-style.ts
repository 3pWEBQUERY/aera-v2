import { contrast, MIN_CONTRAST, textOn } from '@aera/core/theme';
import type { Website } from '@aera/core/website';

export function headerColors(site: Website) {
  const background = site.headerBackground ?? site.style.bg;
  const auto =
    site.headerBackground && contrast(site.style.ink, background) < MIN_CONTRAST
      ? textOn(background)
      : site.style.ink;
  return { background, text: site.headerColor ?? auto };
}
