'use client';
import Link from 'next/link';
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

  const tab = (kind: SiteSection | null, title: string) => {
    const key = kind ?? 'start';
    const hash = kind ? '#' + sectionId(kind) : '';
    const marked = kind === selected ? 'true' : undefined;
    if (home)
      return (
        <Link key={key} href={home + hash} aria-current={marked} prefetch={false}>
          {title}
        </Link>
      );
    const preview = edit && (kind === 'goal' || kind === 'recommendations');
    return (
      <a
        key={key}
        href={preview ? '/seite/ansicht' + hash : hash || '#top'}
        aria-current={marked}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented)
            return;
          clicked.current = performance.now();
          setCurrent(kind);
          if (edit) return;
          const section = kind && document.getElementById(sectionId(kind));
          if (kind && !section) return;
          event.preventDefault();
          if (location.hash !== event.currentTarget.hash)
            history.pushState(null, '', event.currentTarget.hash);
          const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
          if (section) {
            section.tabIndex = -1;
            section.focus({ preventScroll: true });
            section.scrollIntoView({ behavior });
          } else window.scrollTo({ top: 0, behavior });
        }}
      >
        {title}
      </a>
    );
  };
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
