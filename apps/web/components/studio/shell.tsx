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
import { MEMBER_HOME } from '@/lib/paths';
import { useUnread } from '../inbox/use-unread';

export type StudioView =
  | 'start'
  | 'posts'
  | 'calendar'
  | 'collections'
  | 'inbox'
  | 'broadcasts'
  | 'alerts'
  | 'offers'
  | 'promos'
  | 'buttons'
  | 'people'
  | 'keep'
  | 'income'
  | 'stats'
  | 'design'
  | 'links'
  | 'seo'
  | 'languages'
  | 'tracking'
  | 'domain'
  | 'referral'
  | 'recommend'
  | 'campaigns'
  | 'import'
  | 'tariff'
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
  inbox: { key: 'inbox', href: '/studio/postfach', icon: 'inbox' },
  broadcasts: { key: 'broadcasts', href: '/studio/rundnachrichten', icon: 'share' },
  alerts: { key: 'alerts', href: '/studio/stream-alerts', icon: 'stream_tools' },
  offers: { key: 'offers', href: '/studio/angebote', icon: 'shop' },
  promos: { key: 'promos', href: '/studio/rabatte', icon: 'percent' },
  buttons: { key: 'buttons', href: '/studio/knoepfe', icon: 'card' },
  people: { key: 'people', href: '/studio/mitglieder', icon: 'community' },
  keep: { key: 'keep', href: '/studio/bindung', icon: 'memberships' },
  income: { key: 'income', href: '/studio/einnahmen', icon: 'tips' },
  stats: { key: 'stats', href: '/studio/auswertungen', icon: 'poll' },
  design: { key: 'design', href: '/studio/design', icon: 'art' },
  links: { key: 'links', href: '/studio/links', icon: 'link' },
  seo: { key: 'seo', href: '/studio/suche', icon: 'search' },
  languages: { key: 'languages', href: '/studio/sprachen', icon: 'globe' },
  tracking: { key: 'tracking', href: '/studio/kurzlinks', icon: 'external' },
  domain: { key: 'domain', href: '/studio/domain', icon: 'page' },
  referral: { key: 'referral', href: '/studio/werben', icon: 'community' },
  recommend: { key: 'recommend', href: '/studio/empfehlungen', icon: 'share' },
  campaigns: { key: 'campaigns', href: '/studio/aktionsseiten', icon: 'clock' },
  import: { key: 'import', href: '/studio/umzug', icon: 'upload' },
  tariff: { key: 'tariff', href: '/studio/tarif', icon: 'card' },
  settings: { key: 'settings', href: '/studio/einstellungen', icon: 'settings' },
};

/** Zeigt nur, was eingeschaltet ist (SN-2). Bereiche kommen dazu, sobald es sie gibt. */
function menu({
  features,
}: AreaData): { group?: 'contents' | 'contactGroup' | 'siteGroup'; items: Item[] }[] {
  const on = (...keys: string[]) => features.some((f) => f.enabled && keys.includes(f.key));
  return [
    { items: [ITEMS.start] },
    ...(on('posts')
      ? [{ group: 'contents' as const, items: [ITEMS.posts, ITEMS.calendar, ITEMS.collections] }]
      : []),
    ...(on('inbox') ? [{ group: 'contactGroup' as const, items: [ITEMS.inbox, ITEMS.broadcasts] }] : []),
    ...(on('memberships', 'shop', 'tips')
      ? [{ items: [ITEMS.offers, ITEMS.promos, ITEMS.campaigns, ITEMS.buttons] }]
      : []),
    {
      items: [ITEMS.people, ...(on('memberships') ? [ITEMS.keep] : []), ITEMS.income, ITEMS.stats],
    },
    ...(on('stream_tools') ? [{ items: [ITEMS.alerts] }] : []),
    {
      group: 'siteGroup',
      items: [ITEMS.design, ITEMS.links, ITEMS.tracking, ITEMS.seo, ITEMS.languages, ITEMS.domain],
    },
    { items: [ITEMS.recommend, ITEMS.import, ITEMS.referral, ITEMS.tariff, ITEMS.settings] },
  ];
}
const GROUP_ICONS = { contents: 'writing', contactGroup: 'inbox', siteGroup: 'page' } as const;
/** So viele Punkte haben auf dem Handy neben «Mehr» Platz (SN-1). */
const DOCK = 4;

/** Rahmen des Studios: Seitenleiste, auf dem Handy eine untere Leiste. */
export function Shell({
  view,
  title,
  back,
  actions,
  children,
}: {
  view: StudioView;
  /** Überschrift einer Unterseite; sonst steht dort der Name des Bereichs. */
  title?: string;
  /** Weg von einer Unterseite zurück. */
  back?: { href: string; label: string };
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const {
    studio: t,
    promos,
    library: { memberArea },
  } = useMessages();
  const { data } = useArea();
  const { creator } = data;
  const [more, setMore] = useState(false);
  const unread = useUnread(
    'creator',
    data.unread,
    data.features.some((f) => f.key === 'inbox' && f.enabled),
  );
  const nameOf = (key: StudioView) =>
    key === 'tariff' ? t.tariff.title : key === 'promos' ? promos.title : t[key];
  const groups = menu(data);
  const every = groups.flatMap((g) => g.items);
  /** Selten gebraucht, darum auf dem Handy immer unter «Mehr». */
  const second = every.filter((item) =>
    [
      'calendar',
      'collections',
      'broadcasts',
      'alerts',
      'keep',
      'promos',
      'buttons',
      'design',
      'links',
      'seo',
      'languages',
      'tracking',
      'domain',
      'referral',
      'recommend',
      'campaigns',
      'import',
      'tariff',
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
      {nameOf(item.key)}
      {item.key === 'inbox' && unread && (
        <i className="news">
          <span className="vh">{t.unread}</span>
        </i>
      )}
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
        {back && (
          <Link className="trail" href={back.href}>
            <Icon name="back" size={18} />
            {back.label}
          </Link>
        )}
        <div className="heading">
          <h1>{title ?? nameOf(view)}</h1>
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
            <Link href={MEMBER_HOME} className="nav-item">
              <Icon name="memberships" />
              {memberArea}
            </Link>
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
