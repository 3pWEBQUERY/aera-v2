'use client';
import Link from 'next/link';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { readSidebar, SIDEBAR_COOKIE, writeSidebar, type SidebarState } from '@/lib/sidebar';
import { Menu } from './area/menu';
import { BetaBadge } from './beta-badge';
import { Brand } from './brand';
import { useMessages } from './i18n';
import { Icon, type IconName } from './icons';

export interface NavItem {
  key: string;
  href: string;
  icon: IconName;
  name: string;
  beta?: boolean;
  /** Punkt für Neues, mit diesem Text für Hilfsmittel. */
  news?: string;
}
/** Ein Punkt allein oder eine Kategorie mit mehreren. */
export type NavPart = NavItem | { key: string; icon: IconName; name: string; items: NavItem[] };

const Context = createContext<{ state: SidebarState; change: (next: SidebarState) => void } | null>(null);

/** Steht im äussersten Rahmen, damit der Zustand beim Wechseln der Seite bleibt. */
export function SidebarProvider({ initial, children }: { initial?: string; children: React.ReactNode }) {
  const [state, setState] = useState(() => readSidebar(initial));
  const change = (next: SidebarState) => {
    setState(next);
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${SIDEBAR_COOKIE}=${writeSidebar(next)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  };
  return <Context value={{ state, change }}>{children}</Context>;
}
export const useSidebar = () => useContext(Context)!;

const News = ({ text }: { text?: string }) =>
  text ? (
    <i className="news">
      <span className="vh">{text}</span>
    </i>
  ) : null;

export function NavLink({ item, view, sub }: { item: NavItem; view: string; sub?: boolean }) {
  return (
    <Link
      href={item.href}
      className={sub ? 'nav-item sub' : 'nav-item'}
      aria-current={item.key === view ? 'page' : undefined}
      data-tip={item.name}
      data-beta={item.beta}
    >
      {!sub && <Icon name={item.icon} />}
      <span className="nav-name">{item.name}</span>
      {item.beta && <BetaBadge decorative />}
      <News text={item.news} />
    </Link>
  );
}

export type Accordion = {
  open: string | undefined;
  toggle: (key: string) => void;
};

/** Bei geschlossenem Menü bleibt die aktive Seite sichtbar. */
function Group({
  group,
  view,
  openAtFirst,
  accordion,
}: {
  group: Extract<NavPart, { items: NavItem[] }>;
  view: string;
  openAtFirst: boolean;
  accordion?: Accordion;
}) {
  const { state, change } = useSidebar();
  const id = useId();
  const open = accordion ? accordion.open === group.key : (state.groups[group.key] ?? openAtFirst);
  const current = group.items.filter((item) => item.key === view);
  const shown = open ? group.items : accordion?.open ? [] : current;
  const trigger = useRef<HTMLButtonElement>(null);
  const reveal = useRef(false);
  useLayoutEffect(() => {
    if (!reveal.current) return;
    reveal.current = false;
    const section = trigger.current?.parentElement;
    if (section && open) {
      // Bei langen Listen den Anfang zeigen, auch wenn gerade eine andere Gruppe zugegangen ist.
      section.scrollIntoView({ block: 'nearest' });
      trigger.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [open]);
  return (
    <div role="group" aria-label={group.name}>
      <button
        type="button"
        ref={trigger}
        className={current.length && !shown.length ? 'nav-item nav-group here' : 'nav-item nav-group'}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (accordion) {
            reveal.current = !open;
            accordion.toggle(group.key);
          } else change({ ...state, groups: { ...state.groups, [group.key]: !open } });
        }}
      >
        <Icon name={group.icon} />
        <span className="nav-name">{group.name}</span>
        {!open && <News text={group.items.find((item) => item.news && item.key !== view)?.news} />}
        <Icon name="down" size={16} />
      </button>
      <div id={id} className="nav-items" hidden={!shown.length}>
        {shown.map((item) => (
          <NavLink key={item.key} item={item} view={view} sub />
        ))}
      </div>
    </div>
  );
}

export function NavParts({
  parts,
  view,
  openAtFirst = [],
  rail,
  accordion,
}: {
  parts: NavPart[];
  view: string;
  /** Kategorien, die offen sind, solange niemand etwas umgestellt hat. */
  openAtFirst?: string[];
  rail?: boolean;
  accordion?: Accordion;
}) {
  if (rail)
    return parts.map((part) =>
      'items' in part ? (
        <Flyout
          key={part.key}
          icon={part.icon}
          name={part.name}
          here={part.items.some((item) => item.key === view)}
          news={part.items.find((item) => item.news)?.news}
          count={part.items.length}
        >
          {part.items.map((item) => (
            <Link key={item.key} href={item.href} aria-current={item.key === view ? 'page' : undefined}>
              {item.name}
              {item.beta && <BetaBadge decorative />}
              <News text={item.news} />
            </Link>
          ))}
        </Flyout>
      ) : (
        <NavLink key={part.key} item={part} view={view} />
      ),
    );
  return parts.map((part) =>
    'items' in part ? (
      <Group
        key={part.key}
        group={part}
        view={view}
        openAtFirst={openAtFirst.includes(part.key)}
        accordion={accordion}
      />
    ) : (
      <NavLink key={part.key} item={part} view={view} />
    ),
  );
}

/** Symbol in der schmalen Leiste, das seine Punkte daneben öffnet. */
export function Flyout({
  icon,
  name,
  here,
  news,
  count,
  className = '',
  children,
}: {
  icon: IconName;
  name: string;
  /** Die offene Seite gehört dazu. */
  here?: boolean;
  news?: string;
  /** Anzahl Punkte, damit die Liste unten nicht aus dem Fenster ragt. */
  count: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`flyout ${className}`}
      data-tip={name}
      style={{ '--count': count } as React.CSSProperties}
      onClickCapture={({ currentTarget }) =>
        currentTarget.style.setProperty('--top', `${currentTarget.getBoundingClientRect().top}px`)
      }
    >
      <Menu
        className={here ? 'nav-item here' : 'nav-item'}
        button={
          <>
            <Icon name={icon} />
            <span className="nav-name">{name}</span>
            <News text={news} />
          </>
        }
      >
        <p aria-hidden="true">{name}</p>
        {children}
      </Menu>
    </div>
  );
}

/** Die Leiste entsteht auf jeder Seite neu. Darum merkt sie sich hier, wie weit gescrollt war. */
let scrolled = 0;

/** Seitenleiste von Studio und Admin-Bereich. */
export function Side({
  label,
  parts = [],
  view,
  openAtFirst,
  top,
  children,
  foot,
}: {
  label: string;
  parts?: NavPart[];
  view: string;
  openAtFirst?: string[];
  /** Zwischen Marke und Menü. */
  top?: React.ReactNode;
  /** Im Studio sind Schnellzugriff, Kategorien und Verwaltung getrennt. */
  children?: React.ReactNode;
  foot: React.ReactNode;
}) {
  const t = useMessages().sidebar;
  const { state, change } = useSidebar();
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const list = nav.current!;
    list.scrollTop = scrolled;
    list.querySelector('.nav-item.here, [aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [state.rail]);
  const toggle = state.rail ? t.expand : t.collapse;
  return (
    <SidePanel rail={state.rail}>
      <div className="side-top">
        <Brand />
        <button
          type="button"
          className="icon-btn side-switch"
          aria-label={toggle}
          title={state.rail ? undefined : toggle}
          data-tip={toggle}
          onClick={() => change({ ...state, rail: !state.rail })}
        >
          <Icon name="sidebar" />
        </button>
      </div>
      {top}
      <nav
        ref={nav}
        className="side-nav"
        aria-label={label}
        onScrollCapture={({ currentTarget, target }) => {
          if (currentTarget === target) scrolled = currentTarget.scrollTop;
        }}
      >
        {children ?? <NavParts parts={parts} view={view} openAtFirst={openAtFirst} rail={state.rail} />}
      </nav>
      {foot}
    </SidePanel>
  );
}

/** Derselbe Hinweis für Symbole im Studio, in der Verwaltung und auf Creator-Seiten. */
export function SidePanel({
  as: Element = 'header',
  rail,
  label,
  children,
}: {
  as?: 'header' | 'aside';
  rail: boolean;
  label?: string;
  children: React.ReactNode;
}) {
  const [tip, setTip] = useState<{ text: string; top: number; beta: boolean } | null>(null);
  const shown = tip !== null;
  useEffect(() => {
    if (!shown) return;
    // Am Dokument, denn beim Darüberfahren liegt der Fokus anderswo.
    const escape = ({ key }: KeyboardEvent) => key === 'Escape' && setTip(null);
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [shown]);
  const show = (target: EventTarget) => {
    const owner = (target as Element).closest<HTMLElement>('[data-tip]');
    // Neben einer offenen Liste steht der Name schon darin.
    if (
      !owner ||
      (!rail && !owner.hasAttribute('data-always-tip')) ||
      owner.querySelector('[aria-expanded="true"]')
    )
      return setTip(null);
    const { top, height } = owner.getBoundingClientRect();
    setTip({ text: owner.dataset.tip!, top: top + height / 2, beta: !!owner.dataset.beta });
  };
  return (
    <Element
      className="side"
      aria-label={label}
      onScrollCapture={() => setTip(null)}
      onPointerOver={(event) => event.pointerType === 'mouse' && show(event.target)}
      onPointerLeave={() => setTip(null)}
      onFocus={({ target }) => target.matches(':focus-visible') && show(target)}
      onBlur={() => setTip(null)}
      onClick={() => setTip(null)}
    >
      {children}
      {tip && (
        <span role="tooltip" className="side-tip" aria-hidden="true" style={{ top: tip.top }}>
          {tip.text}
          {tip.beta && <BetaBadge decorative />}
        </span>
      )}
    </Element>
  );
}
