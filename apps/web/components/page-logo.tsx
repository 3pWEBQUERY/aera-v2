import type { ReactNode } from 'react';
import { imagePath } from '@/lib/images';
import type { Theme } from '@/lib/types';

export function PageLogo({ theme, label = '' }: { theme: Theme; label?: string }) {
  const { logo, logo_color } = theme;
  if (!logo) return null;
  const src = imagePath(logo);
  if (!theme.logo_is_svg || !logo_color) return <img className="cp-logo" src={src} alt={label} />;
  return (
    <span
      className="cp-logo"
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={!label}
      style={{ aspectRatio: `${logo.width ?? 1} / ${logo.height ?? 1}` }}
    >
      <span style={{ backgroundColor: logo_color, maskImage: `url("${src}")` }} />
    </span>
  );
}

export function PageName({ theme, children }: { theme: Theme; children: ReactNode }) {
  if (!theme.logo) return children;
  return (
    <div className="cp-identity">
      <PageLogo theme={theme} />
      {children}
    </div>
  );
}
