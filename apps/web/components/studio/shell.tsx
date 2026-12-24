'use client';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AreaData } from '@/lib/area';
import { useArea } from '../area/area';
import { AccountMenu, CreateMenu, Views } from '../area/head';
import { Brand } from '../brand';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { MEMBER_HOME } from '@/lib/paths';
import { may, mayOpen } from '@/lib/team';
import { useUnread } from '../inbox/use-unread';
import { Find } from './find';

export type StudioView =
  | 'start'
  | 'posts'
  | 'comments'
  | 'calendar'
  | 'collections'
  | 'inbox'
  | 'broadcasts'
  | 'requests'
  | 'calls'
  | 'alerts'
  | 'forum'
  | 'chat'
  | 'discord'
  | 'channels'
  | 'offers'
  | 'promos'
  | 'buttons'
  | 'people'
  | 'keep'
  | 'automations'
  | 'income'
  | 'stats'
  | 'design'
  | 'postDisplay'
  | 'links'
  | 'seo'
  | 'languages'
  | 'tracking'
  | 'domain'
  | 'referral'
  | 'recommend'
  | 'campaigns'
  | 'import'
  | 'team'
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
  comments: { key: 'comments', href: '/studio/kommentare', icon: 'text' },
  calendar: { key: 'calendar', href: '/studio/kalender', icon: 'calendar' },
  collections: { key: 'collections', href: '/studio/sammlungen', icon: 'collections' },
  inbox: { key: 'inbox', href: '/studio/postfach', icon: 'inbox' },
  broadcasts: { key: 'broadcasts', href: '/studio/rundnachrichten', icon: 'share' },
  requests: { key: 'requests', href: '/studio/anfragen', icon: 'smile' },
  calls: { key: 'calls', href: '/studio/calls', icon: 'camera' },
  alerts: { key: 'alerts', href: '/studio/stream-alerts', icon: 'stream_tools' },
  forum: { key: 'forum', href: '/studio/forum', icon: 'community' },
  chat: { key: 'chat', href: '/studio/chat', icon: 'chat' },
  discord: { key: 'discord', href: '/studio/discord', icon: 'community' },
  channels: { key: 'channels', href: '/studio/kanaele', icon: 'film' },
  offers: { key: 'offers', href: '/studio/angebote', icon: 'shop' },
  promos: { key: 'promos', href: '/studio/rabatte', icon: 'percent' },
  buttons: { key: 'buttons', href: '/studio/knoepfe', icon: 'card' },
  people: { key: 'people', href: '/studio/mitglieder', icon: 'community' },
  keep: { key: 'keep', href: '/studio/bindung', icon: 'memberships' },
  automations: { key: 'automations', href: '/studio/automationen', icon: 'automation' },
  income: { key: 'income', href: '/studio/einnahmen', icon: 'tips' },
  stats: { key: 'stats', href: '/studio/auswertungen', icon: 'poll' },
  design: { key: 'design', href: '/studio/design', icon: 'art' },
  postDisplay: { key: 'postDisplay', href: '/studio/beitragsansicht', icon: 'posts' },
  links: { key: 'links', href: '/studio/links', icon: 'link' },
  seo: { key: 'seo', href: '/studio/suche', icon: 'search' },
  languages: { key: 'languages', href: '/studio/sprachen', icon: 'globe' },
  tracking: { key: 'tracking', href: '/studio/kurzlinks', icon: 'external' },
  domain: { key: 'domain', href: '/studio/domain', icon: 'page' },
  referral: { key: 'referral', href: '/studio/werben', icon: 'community' },
  recommend: { key: 'recommend', href: '/studio/empfehlungen', icon: 'share' },
  campaigns: { key: 'campaigns', href: '/studio/aktionsseiten', icon: 'clock' },
  import: { key: 'import', href: '/studio/umzug', icon: 'upload' },
  team: { key: 'team', href: '/studio/team', icon: 'person' },
  tariff: { key: 'tariff', href: '/studio/tarif', icon: 'card' },
  settings: { key: 'settings', href: '/studio/einstellungen', icon: 'settings' },
};

/** Zeigt nur, was eingeschaltet ist (SN-2) und was die Rolle im Team erlaubt (ST-9). */
function menu({
  features,
  user,
}: AreaData): { group?: 'contents' | 'contactGroup' | 'siteGroup'; items: Item[] }[] {
  const on = (...keys: string[]) => features.some((f) => f.enabled && keys.includes(f.key));
  const all = [
    { items: [ITEMS.start] },
    ...(on('posts')
      ? [
          {
            group: 'contents' as const,
            items: [ITEMS.posts, ITEMS.calendar, ITEMS.collections, ITEMS.comments],
          },
        ]
      : []),
    ...(on('inbox')
      ? [
          {
            group: 'contactGroup' as const,
            items: [ITEMS.inbox, ITEMS.requests, ITEMS.calls, ITEMS.broadcasts],
          },
        ]
      : []),
    {
      items: [
        ...(on('forum') ? [ITEMS.forum, ITEMS.chat] : []),
        ...(on('memberships') ? [ITEMS.discord] : []),
      ],
    },
    ...(on('memberships', 'shop', 'tips')
      ? [{ items: [ITEMS.offers, ITEMS.promos, ITEMS.campaigns, ITEMS.buttons] }]
      : []),
    {
      items: [
        ITEMS.people,
        ...(on('memberships') ? [ITEMS.keep] : []),
        ITEMS.automations,
        ITEMS.income,
        ITEMS.stats,
      ],
    },
    ...(on('stream_tools') ? [{ items: [ITEMS.alerts, ITEMS.channels] }] : []),
    {
      group: 'siteGroup' as const,
      items: [
        ITEMS.design,
        ...(on('posts') ? [ITEMS.postDisplay] : []),
        ITEMS.links,
        ITEMS.tracking,
        ITEMS.seo,
        ITEMS.languages,
        ITEMS.domain,
      ],
    },
    { items: [ITEMS.recommend, ITEMS.import, ITEMS.referral, ITEMS.team, ITEMS.tariff, ITEMS.settings] },
  ];
  return all
    .map((part) => ({ ...part, items: part.items.filter((item) => mayOpen(user, item.href)) }))
    .filter(({ items }) => items.length > 0);
}
const GROUP_ICONS = { contents: 'writing', contactGroup: 'inbox', siteGroup: 'page' } as const;
const never = () => () => {};
/** Tasten für die Suche, wie sie auf diesem Gerät heissen. Der Server kennt es nicht und lässt sie weg. */
const useSearchKeys = (ctrl: string) =>
  useSyncExternalStore(
    never,
    () => (/Mac|iP/.test(navigator.platform) ? '⌘ K' : `${ctrl} K`),
    () => null,
  );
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
    postDisplay,
    library: { memberArea },
    find,
  } = useMessages();
  const { data } = useArea();
  const { creator, user } = data;
  const searchKeys = useSearchKeys(find.keys.ctrl);
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState(false);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== 'k' ||
        !(event.metaKey || event.ctrlKey) ||
        event.shiftKey ||
        event.altKey
      )
        return;
      // Im Editor setzt dieselbe Taste einen Link.
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      setSearch(true);
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);
  const unread = useUnread(
    'creator',
    data.unread,
    may(user, 'inbox') && data.features.some((f) => f.key === 'inbox' && f.enabled),
  );
  const nameOf = (key: StudioView) =>
    key === 'tariff'
      ? t.tariff.title
      : key === 'promos'
        ? promos.title
        : key === 'postDisplay'
          ? postDisplay.title
          : t[key];
  const groups = menu(data);
  const every = groups.flatMap((g) => g.items);
  /** Selten gebraucht, darum auf dem Handy immer unter «Mehr». Ein Teammitglied hat wenige Punkte. */
  const second = every.filter(
    (item) =>
      !user.team &&
      [
        'calendar',
        'collections',
        'comments',
        'broadcasts',
        'requests',
        'calls',
        'alerts',
        'channels',
        'forum',
        'chat',
        'discord',
        'keep',
        'automations',
        'promos',
        'buttons',
        'design',
        'postDisplay',
        'links',
        'seo',
        'languages',
        'tracking',
        'domain',
        'referral',
        'recommend',
        'campaigns',
        'import',
        'team',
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
        {!user.team && <Views view="studio" />}
        <nav className="side-nav" aria-label={t.nav}>
          <button
            type="button"
            className="nav-item find-open"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={() => setSearch(true)}
          >
            <Icon name="search" />
            {find.open}
            {searchKeys && <kbd aria-hidden="true">{searchKeys}</kbd>}
          </button>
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
          <button
            type="button"
            className="icon-btn find-quick"
            aria-label={find.open}
            aria-haspopup="dialog"
            onClick={() => setSearch(true)}
          >
            <Icon name="search" />
          </button>
          <AccountMenu />
          <span>
            <strong>{creator.name}</strong>
            <small>{user.team ? t.inTeam : t.pageStatus[creator.status]}</small>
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
      {search && (
        <Find
          areas={every.map((item) => ({ ...item, name: nameOf(item.key) }))}
          onClose={() => setSearch(false)}
        />
      )}
      {more && (
        <Dialog title={t.more} onClose={() => setMore(false)}>
          <nav className="more-list" aria-label={t.more} onClick={() => setMore(false)}>
            <button type="button" className="nav-item" aria-haspopup="dialog" onClick={() => setSearch(true)}>
              <Icon name="search" />
              {find.open}
            </button>
            {rest.map((item) => link(item))}
            {user.team_count > 0 && (
              <Link href="/team" className="nav-item">
                <Icon name="community" />
                {t.switchTeam}
              </Link>
            )}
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
