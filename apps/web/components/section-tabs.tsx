'use client';
import { useEffect, useRef, useState } from 'react';
import { useMessages } from './i18n';
import { sectionId, type SiteSection } from './page-parts';

/** Auf der Startseite folgen die Reiter dem Scrollen, auf Unterseiten führen sie zurück zum Abschnitt. */
export function SectionTabs({
  items,
  home,
  active,
}: {
  items: { kind: SiteSection; title: string }[];
  home?: string;
  active?: SiteSection;
}) {
  const t = useMessages().area;
  const nav = useRef<HTMLElement>(null);
  /** Nach einem Klick bleibt der gewählte Reiter markiert, auch wenn die Seite zu kurz ist, um ganz hinzurollen. */
  const clicked = useRef(-Infinity);
  const [current, setCurrent] = useState<SiteSection | null>(null);
  const kinds = items.map((item) => item.kind).join();
  const selected = home ? active : current;

  useEffect(() => {
    const element = nav.current!;
    const reveal = () => {
      const tab = element.querySelector<HTMLElement>('[aria-current]');
      if (!tab) return;
      const left = tab.offsetLeft - element.scrollLeft;
      if (left < 0 || left + tab.offsetWidth > element.clientWidth)
        element.scrollLeft = tab.offsetLeft - (element.clientWidth - tab.offsetWidth) / 2;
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
      const passed = (kinds.split(',') as SiteSection[]).filter(
        (kind) => (document.getElementById(sectionId(kind))?.getBoundingClientRect().top ?? Infinity) <= line,
      );
      setCurrent(window.scrollY > 0 ? (passed.at(-1) ?? null) : null);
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
      key={kind}
      href={kind ? `${home ?? ''}#${sectionId(kind)}` : (home ?? '#top')}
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
      {tab(null, t.tabStart)}
      {items.map(({ kind, title }) => tab(kind, title))}
    </nav>
  );
}
