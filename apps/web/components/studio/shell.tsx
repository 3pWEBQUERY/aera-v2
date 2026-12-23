'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { AreaData } from '@/lib/area';
import { useArea } from '../area/area';
import { AccountMenu, CreateMenu, Views } from '../area/head';
import { Brand } from '../brand';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';

export type StudioView =
  | 'start'
  | 'posts'
  | 'calendar'
  | 'collections'
  | 'offers'
  | 'design'
  | 'links'
  | 'seo'
  | 'tracking'
  | 'domain'
  | 'referral'
  | 'import'
  | 'settings';
interface Item {
  key: StudioView;
  href: string;
  icon: IconName;
}
const ITEMS: Record<StudioView, Item> = {
  start: { key: 'start', href: '/studio', icon: 'home' },
  posts: { key: 'posts', href: '/studio/beitraege', icon: 'posts' },
  calendar: { key: 'calendar', href: '/studio/kalender', icon: 'calendar' },
  collections: { key: 'collections', href: '/studio/sammlungen', icon: 'collections' },
  offers: { key: 'offers', href: '/studio/angebote', icon: 'shop' },
  design: { key: 'design', href: '/studio/design', icon: 'art' },
  links: { key: 'links', href: '/studio/links', icon: 'link' },
  seo: { key: 'seo', href: '/studio/suche', icon: 'search' },
  tracking: { key: 'tracking', href: '/studio/kurzlinks', icon: 'external' },
  domain: { key: 'domain', href: '/studio/domain', icon: 'page' },
  referral: { key: 'referral', href: '/studio/werben', icon: 'community' },
  import: { key: 'import', href: '/studio/umzug', icon: 'upload' },
  settings: { key: 'settings', href: '/studio/einstellungen', icon: 'settings' },
};

/** Zeigt nur, was eingeschaltet ist (SN-2). Bereiche kommen dazu, sobald es sie gibt. */
function menu({ features }: AreaData): { group?: 'contents' | 'siteGroup'; items: Item[] }[] {
  const on = (...keys: string[]) => features.some((f) => f.enabled && keys.includes(f.key));
  return [
    { items: [ITEMS.start] },
    ...(on('posts')
      ? [{ group: 'contents' as const, items: [ITEMS.posts, ITEMS.calendar, ITEMS.collections] }]
      : []),
    ...(on('memberships', 'shop', 'tips') ? [{ items: [ITEMS.offers] }] : []),
    { group: 'siteGroup', items: [ITEMS.design, ITEMS.links, ITEMS.tracking, ITEMS.seo, ITEMS.domain] },
    { items: [ITEMS.import, ITEMS.referral, ITEMS.settings] },
  ];
}
const GROUP_ICONS = { contents: 'writing', siteGroup: 'page' } as const;
/** So viele Punkte haben auf dem Handy neben «Mehr» Platz (SN-1). */
const DOCK = 4;

/** Rahmen des Studios: Seitenleiste, auf dem Handy eine untere Leiste. */
export function Shell({
  view,
  actions,
  children,
}: {
  view: StudioView;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useMessages().studio;
  const { data } = useArea();
  const { creator } = data;
  const [more, setMore] = useState(false);
  const groups = menu(data);
  const every = groups.flatMap((g) => g.items);
  /** Selten gebraucht, darum auf dem Handy immer unter «Mehr». */
  const second = every.filter((item) =>
    [
      'collections',
      'design',
      'links',
      'seo',
      'tracking',
      'domain',
      'referral',
      'import',
      'settings',
    ].includes(item.key),
  );
  const all = every.filter((item) => !second.includes(item));
  const dock = all.slice(0, DOCK);
  const rest = [...all.slice(DOCK), ...second];
  const link = (item: Item, sub = false, icon = !sub) => (
    <Link
      key={item.key}
      href={item.href}
      className={sub ? 'nav-item sub' : 'nav-item'}
      aria-current={item.key === view ? 'page' : undefined}
    >
      {icon && <Icon name={item.icon} />}
      {t[item.key]}
    </Link>
  );
  return (
    <div className="studio">
      <header className="side">
        <Brand />
        <Views view="studio" />
        <nav className="side-nav" aria-label={t.nav}>
          {groups.map(({ group, items }) =>
            group ? (
              <div key={group} role="group" aria-label={t[group]}>
                <span className="nav-item" aria-hidden="true">
                  <Icon name={GROUP_ICONS[group]} />
                  {t[group]}
                </span>
                {items.map((item) => link(item, true))}
              </div>
            ) : (
              items.map((item) => link(item))
            ),
          )}
        </nav>
        <div className="side-foot">
          <AccountMenu />
          <span>
            <strong>{creator.name}</strong>
            <small>{t.pageStatus[creator.status]}</small>
          </span>
        </div>
      </header>
      <main id="inhalt">
        <div className="heading">
          <h1>{t[view]}</h1>
          <div className="heading-actions">
            {actions}
            <CreateMenu primary />
          </div>
        </div>
        {children}
      </main>
      <nav className="dock" aria-label={t.nav}>
        {dock.map((item) => link(item, false, true))}
        <button
          type="button"
          className={rest.some((item) => item.key === view) ? 'nav-item here' : 'nav-item'}
          aria-haspopup="dialog"
          onClick={() => setMore(true)}
        >
          <Icon name="more" />
          {t.more}
        </button>
      </nav>
      {more && (
        <Dialog title={t.more} onClose={() => setMore(false)}>
          <nav className="more-list" aria-label={t.more} onClick={() => setMore(false)}>
            {rest.map((item) => link(item))}
            <Link href="/konto" className="nav-item">
              <Icon name="person" />
              {t.account}
            </Link>
          </nav>
        </Dialog>
      )}
    </div>
  );
}
