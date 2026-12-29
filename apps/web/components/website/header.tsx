'use client';

import type { Website } from '@aera/core/website';
import Link, { useLinkStatus } from 'next/link';
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import styles from './header.module.css';

/** Ein fixer Titelbereich steht auch am Seitenende noch links. Sein Ziel ist der Seitenanfang. */
export function scrollWebsite(section: HTMLElement | null, preview?: HTMLElement, animate = true) {
  let top = 0;
  const style = section && getComputedStyle(section);
  if (section && style && style.position !== 'sticky') {
    const offset = preview
      ? preview.scrollTop - preview.getBoundingClientRect().top - preview.clientTop
      : window.scrollY;
    top = section.getBoundingClientRect().top + offset - parseFloat(style.scrollMarginTop);
  }
  const smooth = animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  (preview ?? window).scrollTo({ top, behavior: smooth ? 'smooth' : 'instant' });
}

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span className={styles.pending} aria-hidden="true" /> : null;
}

/** Innerhalb der Seite bleiben auch die aktuelle Sprache und laufende Medien erhalten. */
export function NavigationLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={className}
      prefetch={false}
      onNavigate={(event) => {
        const url = new URL(href, location.href);
        if (url.search || url.pathname.replace(/\/$/, '') !== location.pathname.replace(/\/$/, '')) return;
        const blocks = document.querySelector('.ov-page .ow-body > .ow-blocks');
        if (!blocks) return;
        const section = url.hash ? document.getElementById(url.hash.slice(1)) : null;
        if (url.hash && (!section || !blocks.contains(section))) return;
        event.preventDefault();
        if (location.hash !== url.hash)
          history.pushState(null, '', location.pathname + location.search + url.hash);
        (section ?? document.getElementById('inhalt'))?.focus({ preventScroll: true });
        scrollWebsite(section);
      }}
    >
      {children}
      <Pending />
    </Link>
  );
}

/** Das Menü kann umbrechen. Im Studio zählt die Höhe der Vorschau statt der Fensterhöhe. */
export function WebsiteHeader({
  height,
  menuSize,
  colors,
  divider,
  children,
}: {
  height?: number;
  menuSize?: number;
  colors: { background: string; text: string };
  divider?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const header = ref.current;
    const site = header?.parentElement;
    if (!header || !site) return;
    const preview = site.closest('.we-viewport');
    const measure = () => {
      site.style.setProperty('--split-head', header.getBoundingClientRect().height + 'px');
      if (preview) site.style.setProperty('--split-viewport', preview.clientHeight + 'px');
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header, { box: 'border-box' });
    if (preview) observer.observe(preview);
    return () => {
      observer.disconnect();
      site.style.removeProperty('--split-head');
      site.style.removeProperty('--split-viewport');
    };
  }, []);
  return (
    <header
      className={`ow-head ${styles.header}`}
      data-sized={height ? '' : undefined}
      style={
        {
          '--paper': colors.background,
          '--ink': colors.text,
          '--header-height': height && height + 'px',
          '--header-menu-size': menuSize && menuSize + 'px',
          '--ow-divider': divider === undefined ? undefined : divider ? '1px' : '0px',
        } as CSSProperties
      }
      ref={ref}
    >
      {children}
    </header>
  );
}

export function CompactMenu({
  direction,
  children,
}: {
  direction?: Website['menuDirection'];
  children: ReactNode;
}) {
  return (
    <details
      className="ow-menu"
      data-direction={direction}
      onClick={(event) => {
        // Bei einem Sprung innerhalb derselben Seite bleibt der Kopf montiert.
        if (event.target instanceof Element && event.target.closest('a')) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}
    >
      <summary>Menü</summary>
      <nav aria-label="Website">{children}</nav>
    </details>
  );
}
