'use client';
import { useEffect, useRef, useState } from 'react';
import type { MenuTab } from '@/lib/page-menu';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { sectionId, type SiteSection } from './page-parts';

/** Auf der Startseite folgen die Reiter dem Scrollen, auf Unterseiten führen sie zurück zum Abschnitt. */
export function SectionTabs({
  items,
  home,
  active,
  edit,
}: {
  items: MenuTab[];
  home?: string;
  active?: SiteSection;
  edit?: React.ReactNode;
}) {
  const t = useMessages().area;
  const nav = useRef<HTMLElement>(null);
  /** Nach einem Klick bleibt der gewählte Reiter markiert, auch wenn die Seite zu kurz ist, um ganz hinzurollen. */
  const clicked = useRef(-Infinity);
  const [current, setCurrent] = useState<SiteSection | null>(null);
  const kinds = items
    .map((item) => item.kind)
    .filter((kind) => kind !== 'start' && kind !== 'link')
    .join();
  const selected = home ? active : current;

  useEffect(() => {
    const element = nav.current!;
    const reveal = () => {
      const tab = element.querySelector<HTMLElement>('[aria-current]');
      if (!tab) return;
      const left = tab.offsetLeft - element.scrollLeft;
      const width =
        element.clientWidth - (element.querySelector<HTMLElement>('.cp-tabs-edit')?.offsetWidth ?? 0);
      if (left < 0 || left + tab.offsetWidth > width)
        element.scrollLeft = tab.offsetLeft - (width - tab.offsetWidth) / 2;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(element);
    return () => observer.disconnect();
  }, [selected, kinds]);

  useEffect(() => {
    if (home) return;
    const element = nav.current!;
    const head = document.querySelector<HTMLElement>('.area-head, .cp-header');
    // Der Kopf ist je nach Bildschirm und Hinweis verschieden hoch; die Reiter bleiben direkt darunter stehen.
    const measure = () => element.parentElement!.style.setProperty('--head', `${head?.offsetHeight ?? 0}px`);
    const follow = () => {
      if (performance.now() - clicked.current < 300) return;
      const line = element.getBoundingClientRect().bottom + 48;
      // Die Reihenfolge der Reiter ist unabhängig von der Reihenfolge der Abschnitte.
      let nearest: SiteSection | null = null;
      let top = -Infinity;
      for (const kind of kinds.split(',') as SiteSection[]) {
        const y = document.getElementById(sectionId(kind))?.getBoundingClientRect().top;
        if (y !== undefined && y <= line && y > top) {
          nearest = kind;
          top = y;
        }
      }
      setCurrent(window.scrollY > 0 ? nearest : null);
    };
    measure();
    follow();
    const observer = new ResizeObserver(measure);
    if (head) observer.observe(head);
    window.addEventListener('scroll', follow, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', follow);
    };
  }, [kinds, home]);

  const tab = (kind: SiteSection | null, title: string) => (
    <a
      key={kind ?? 'start'}
      href={
        kind
          ? `${edit && (kind === 'goal' || kind === 'recommendations') ? '/seite/ansicht' : (home ?? '')}#${sectionId(kind)}`
          : (home ?? '#top')
      }
      aria-current={kind === selected ? 'true' : undefined}
      onClick={
        home
          ? undefined
          : () => {
              clicked.current = performance.now();
              setCurrent(kind);
            }
      }
    >
      {title}
    </a>
  );
  return (
    <nav className="cp-tabs" aria-label={t.tabs} ref={nav}>
      {items.map((item, i) =>
        item.kind === 'link' ? (
          <a key={i} href={item.url} target="_blank" rel="noopener noreferrer ugc">
            {item.title} <Icon name="external" size={14} />
          </a>
        ) : (
          tab(item.kind === 'start' ? null : item.kind, item.title)
        ),
      )}
      {edit && <div className="cp-tabs-edit">{edit}</div>}
    </nav>
  );
}
