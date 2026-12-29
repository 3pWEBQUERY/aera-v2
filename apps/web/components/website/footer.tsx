import type { Website } from '@aera/core/website';
import type { ReactNode } from 'react';
import styles from './footer.module.css';

export function WebsiteFooter({ site, links }: { site: Website; links: ReactNode[] }) {
  const title = site.footerTitle?.trim();
  const text = site.footerText?.trim();
  if (!title && !text && !links.length) return null;
  return (
    <div
      className={`ow-foot ${styles.footer}`}
      data-align={site.footerAlign}
      style={{
        textAlign: site.footerAlign,
        backgroundColor: site.footerBackground,
        color: site.footerColor,
        fontSize: site.footerTextSize,
        paddingBlock: site.footerPad,
        borderTop: (site.footerDivider ?? site.style.sectionDivider) ? undefined : 'none',
      }}
    >
      {(title || text) && (
        <div className={styles.copy}>
          {title && (
            <h2 style={{ fontSize: site.footerTitleSize ?? 24, color: site.footerTitleColor }}>{title}</h2>
          )}
          {text && <p>{text}</p>}
        </div>
      )}
      {links.length > 0 && (
        <nav aria-label="Weitere Links" style={{ justifyContent: site.footerAlign }}>
          {links}
        </nav>
      )}
    </div>
  );
}
