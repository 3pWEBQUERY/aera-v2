'use client';

import type { Website } from '@aera/core/website';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** Das Menü kann umbrechen. Im Studio zählt die Höhe der Vorschau statt der Fensterhöhe. */
export function WebsiteHeader({ split, children }: { split: boolean; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const header = ref.current;
    const site = header?.parentElement;
    if (!header || !site) return;
    const preview = site.closest('.we-viewport');
    // Auch der Bearbeiten-Button im Studio braucht die tatsächliche Menühöhe.
    if (!split && !preview) return;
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
  }, [split]);
  return (
    <header className="ow-head" ref={ref}>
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
