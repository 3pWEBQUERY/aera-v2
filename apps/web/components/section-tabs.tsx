'use client';
import type { SectionKind } from '@aera/core/page';
import { useEffect, useRef, useState } from 'react';
import { useMessages } from './i18n';

export const sectionId = (kind: SectionKind) => `abschnitt-${kind}`;

/** Reiter unter dem breiten Titelbild. Sie springen zum Abschnitt und zeigen, welcher gerade zu lesen ist. */
export function SectionTabs({ items }: { items: { kind: SectionKind; title: string }[] }) {
  const t = useMessages().area;
  const nav = useRef<HTMLElement>(null);
  /** Nach einem Klick bleibt der gewählte Reiter markiert, auch wenn die Seite zu kurz ist, um ganz hinzurollen. */
  const clicked = useRef(0);
  const [current, setCurrent] = useState<SectionKind | null>(null);
  const kinds = items.map((item) => item.kind).join();

  useEffect(() => {
    const element = nav.current!;
    const head = document.querySelector<HTMLElement>('.area-head');
    // Der Kopf ist je nach Bildschirm und Hinweis verschieden hoch; die Reiter bleiben direkt darunter stehen.
    const measure = () => element.parentElement!.style.setProperty('--head', `${head?.offsetHeight ?? 0}px`);
    const follow = () => {
      if (performance.now() - clicked.current < 300) return;
      const line = element.getBoundingClientRect().bottom + 48;
      const passed = (kinds.split(',') as SectionKind[]).filter(
        (kind) => (document.getElementById(sectionId(kind))?.getBoundingClientRect().top ?? Infinity) <= line,
      );
      setCurrent(window.scrollY > 0 ? (passed.at(-1) ?? null) : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (head) observer.observe(head);
    window.addEventListener('scroll', follow, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', follow);
    };
  }, [kinds]);

  const tab = (kind: SectionKind | null, title: string) => (
    <a
      key={kind}
      href={kind ? `#${sectionId(kind)}` : '#top'}
      aria-current={kind === current ? 'true' : undefined}
      onClick={() => {
        clicked.current = performance.now();
        setCurrent(kind);
      }}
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
