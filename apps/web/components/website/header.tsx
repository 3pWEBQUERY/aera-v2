'use client';

import type { Website } from '@aera/core/website';
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import styles from './header.module.css';

/** Das Menü kann umbrechen. Im Studio zählt die Höhe der Vorschau statt der Fensterhöhe. */
export function WebsiteHeader({
  split,
  height,
  menuSize,
  colors,
  divider,
  children,
}: {
  split: boolean;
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
    // Auch der Bearbeiten-Button im Studio braucht die tatsächliche Menühöhe.
    if (!split && !preview && !height) return;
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
  }, [split, height]);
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
