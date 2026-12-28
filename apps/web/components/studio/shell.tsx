'use client';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AreaData } from '@/lib/area';
import { useArea } from '../area/area';
import { AccountMenu, CreateMenu, ViewLinks, Views } from '../area/head';
import { BetaBadge } from '../beta-badge';
import { Dialog } from '../dialog';
import { NoticeBell } from '../fan-notices';
import { heading } from '../episodes/formats';
import { useLocale, useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { MEMBER_HOME } from '@/lib/paths';
import { allowsStudioPath, may, mayOpen } from '@/lib/team';
import { useUnread } from '../inbox/use-unread';
import { Flyout, NavLink, NavParts, Side, useSidebar, type NavItem, type NavPart } from '../sidebar';
import { Find } from './find';

export type StudioView =
  | 'start'
  | 'posts'
  | 'comments'
  | 'calendar'
  | 'collections'
  | 'ecosystem'
  | 'episodes'
  | 'football'
  | 'highlights'
  | 'courses'
  | 'inbox'
  | 'broadcasts'
  | 'requests'
  | 'calls'
  | 'alerts'
  | 'forum'
  | 'chat'
  | 'discord'
  | 'channels'
  | 'orders'
  | 'shipping'
  | 'offers'
  | 'goal'
  | 'wishlist'
  | 'promos'
  | 'buttons'
  | 'people'
  | 'keep'
  | 'automations'
  | 'income'
  | 'stats'
  | 'design'
  | 'postDisplay'
  | 'avatars'
  | 'links'
  | 'seo'
  | 'languages'
  | 'tracking'
  | 'domain'
  | 'referral'
  | 'recommend'
  | 'collab'
  | 'campaigns'
  | 'import'
  | 'team'
  | 'tariff'
  | 'settings';
interface Item {
  key: StudioView;
  href: string;
  icon: IconName;
  beta?: boolean;
}
const ITEMS: Record<StudioView, Item> = {
  start: { key: 'start', href: '/studio', icon: 'home' },
  posts: { key: 'posts', href: '/studio/beitraege', icon: 'posts' },
  comments: { key: 'comments', href: '/studio/kommentare', icon: 'text' },
  calendar: { key: 'calendar', href: '/studio/kalender', icon: 'calendar' },
  collections: { key: 'collections', href: '/studio/sammlungen', icon: 'collections' },
  ecosystem: { key: 'ecosystem', href: '/studio/erweiterungen', icon: 'target' },
  episodes: { key: 'episodes', href: '/studio/serien', icon: 'film' },
  football: { key: 'football', href: '/studio/vereinsheft', icon: 'target', beta: true },
  highlights: { key: 'highlights', href: '/studio/highlights', icon: 'video' },
  courses: { key: 'courses', href: '/studio/kurse', icon: 'education' },
  inbox: { key: 'inbox', href: '/studio/postfach', icon: 'inbox' },
  broadcasts: { key: 'broadcasts', href: '/studio/rundnachrichten', icon: 'share' },
  requests: { key: 'requests', href: '/studio/anfragen', icon: 'smile' },
  calls: { key: 'calls', href: '/studio/calls', icon: 'camera' },
  alerts: { key: 'alerts', href: '/studio/stream-alerts', icon: 'stream_tools' },
  forum: { key: 'forum', href: '/studio/forum', icon: 'community' },
  chat: { key: 'chat', href: '/studio/chat', icon: 'chat' },
  discord: { key: 'discord', href: '/studio/discord', icon: 'community' },
  channels: { key: 'channels', href: '/studio/kanaele', icon: 'film' },
  orders: { key: 'orders', href: '/studio/bestellungen', icon: 'shop' },
  shipping: { key: 'shipping', href: '/studio/versand', icon: 'settings' },
  offers: { key: 'offers', href: '/studio/angebote', icon: 'shop' },
  wishlist: { key: 'wishlist', href: '/studio/wunschliste', icon: 'gift' },
  goal: { key: 'goal', href: '/studio/ziel', icon: 'target' },
  promos: { key: 'promos', href: '/studio/rabatte', icon: 'percent' },
  buttons: { key: 'buttons', href: '/studio/knoepfe', icon: 'card' },
  people: { key: 'people', href: '/studio/mitglieder', icon: 'community' },
  keep: { key: 'keep', href: '/studio/bindung', icon: 'memberships' },
  automations: { key: 'automations', href: '/studio/automationen', icon: 'automation' },
  income: { key: 'income', href: '/studio/einnahmen', icon: 'tips' },
  stats: { key: 'stats', href: '/studio/auswertungen', icon: 'poll' },
  design: { key: 'design', href: '/studio/design', icon: 'art' },
  postDisplay: { key: 'postDisplay', href: '/studio/beitragsansicht', icon: 'posts' },
  avatars: { key: 'avatars', href: '/studio/avatare', icon: 'smile' },
  links: { key: 'links', href: '/studio/links', icon: 'link', beta: true },
  seo: { key: 'seo', href: '/studio/suche', icon: 'search' },
  languages: { key: 'languages', href: '/studio/sprachen', icon: 'globe' },
  tracking: { key: 'tracking', href: '/studio/kurzlinks', icon: 'external' },
  domain: { key: 'domain', href: '/studio/domain', icon: 'page', beta: true },
  referral: { key: 'referral', href: '/studio/werben', icon: 'community' },
  recommend: { key: 'recommend', href: '/studio/empfehlungen', icon: 'share' },
  collab: { key: 'collab', href: '/studio/kooperationen', icon: 'community' },
  campaigns: { key: 'campaigns', href: '/studio/aktionsseiten', icon: 'clock' },
  import: { key: 'import', href: '/studio/umzug', icon: 'upload' },
  team: { key: 'team', href: '/studio/team', icon: 'person' },
  tariff: { key: 'tariff', href: '/studio/tarif', icon: 'card' },
  settings: { key: 'settings', href: '/studio/einstellungen', icon: 'settings' },
};

type GroupKey = 'contents' | 'community' | 'sales' | 'growth' | 'streaming' | 'site' | 'manage';
const GROUP_ICONS: Record<GroupKey, IconName> = {
  contents: 'writing',
  community: 'community',
  sales: 'shop',
  growth: 'poll',
  streaming: 'stream_tools',
  site: 'page',
  manage: 'settings',
};

/** Zeigt nur, was eingeschaltet ist (SN-2) und was die Rolle im Team erlaubt (ST-9). */
function menu({ creator, features, user, football }: AreaData): { group?: GroupKey; items: Item[] }[] {
  const on = (...keys: string[]) => features.some((f) => f.enabled && keys.includes(f.key));
  const selling = on('memberships', 'shop', 'tips', 'courses');
  const all: { group?: GroupKey; items: (Item | false)[] }[] = [
    { items: [ITEMS.start, on('inbox') && ITEMS.inbox] },
    {
      group: 'contents',
      items: [
        ...(on('posts') ? [ITEMS.posts, ITEMS.calendar, ITEMS.collections, ITEMS.highlights] : []),
        on('courses') && ITEMS.courses,
        !user.team && ITEMS.episodes,
        !user.team && ITEMS.ecosystem,
        football && ITEMS.football,
      ],
    },
    {
      group: 'community',
      items: [
        ITEMS.people,
        ITEMS.avatars,
        on('posts') && ITEMS.comments,
        on('inbox') && ITEMS.broadcasts,
        on('forum') && ITEMS.forum,
        on('forum') && ITEMS.chat,
        on('memberships') && ITEMS.discord,
      ],
    },
    {
      group: 'sales',
      items: [
        selling && ITEMS.offers,
        ITEMS.orders,
        ITEMS.shipping,
        selling && ITEMS.goal,
        ITEMS.wishlist,
        on('inbox') && ITEMS.requests,
        on('inbox') && ITEMS.calls,
        ITEMS.promos,
        selling && ITEMS.buttons,
        ITEMS.collab,
        ITEMS.income,
      ],
    },
    {
      group: 'growth',
      items: [
        ITEMS.stats,
        on('memberships') && ITEMS.keep,
        ITEMS.automations,
        ITEMS.recommend,
        selling && ITEMS.campaigns,
        ITEMS.tracking,
      ],
    },
    { group: 'streaming', items: on('stream_tools') ? [ITEMS.alerts, ITEMS.channels] : [] },
    {
      group: 'site',
      items: [
        ITEMS.design,
        on('posts') && ITEMS.postDisplay,
        ITEMS.links,
        ITEMS.seo,
        ITEMS.languages,
        ITEMS.domain,
      ],
    },
    {
      group: 'manage',
      items: [ITEMS.settings, ITEMS.team, ITEMS.tariff, ITEMS.import, ITEMS.referral],
    },
  ];
  return all
    .map((part) => ({
      ...part,
      items: part.items
        .filter((item) => item !== false)
        .filter((item) => mayOpen(user, item.href) && allowsStudioPath(creator, item.href)),
    }))
    .filter(({ items }) => items.length > 0);
}
const never = () => () => {};
/** Tasten für die Suche, wie sie auf diesem Gerät heissen. Der Server kennt es nicht und lässt sie weg. */
const useSearchKeys = (ctrl: string) =>
  useSyncExternalStore(
    never,
    () => (/Mac|iP/.test(navigator.platform) ? '⌘ K' : `${ctrl} K`),
    () => null,
  );
/** Auf dem Handy stehen die ersten vier davon neben «Mehr» (SN-1). */
const DOCK: StudioView[] = ['start', 'posts', 'inbox', 'offers', 'people', 'income', 'stats'];
const DOCK_SIZE = 4;

/** Rahmen des Studios: Seitenleiste, auf dem Handy eine untere Leiste. */
export function Shell({
  view,
  title,
  back,
  beside,
  actions,
  createMenu,
  overlay,
  children,
}: {
  view: StudioView;
  /** Überschrift einer Unterseite; sonst steht dort der Name des Bereichs. */
  title?: string;
  /** Weg von einer Unterseite zurück. */
  back?: { href: string; label: string };
  /** Steht gleich neben der Überschrift. */
  beside?: React.ReactNode;
  actions?: React.ReactNode;
  createMenu?: React.ReactNode;
  overlay?: React.ReactNode;
  children: React.ReactNode;
}) {
  const {
    studio: t,
    area,
    fm,
    promos,
    goals,
    wishes,
    highlights,
    postDisplay,
    avatars,
    library: { memberArea },
    find,
  } = useMessages();
  const { data } = useArea();
  const { state } = useSidebar();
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
  const status = user.team ? t.inTeam : t.pageStatus[creator.status];
  const de = useLocale() === 'de';
  const nameOf = (key: StudioView) =>
    key === 'ecosystem'
      ? de
        ? 'Erweiterungen'
        : 'Extensions'
      : key === 'episodes'
        ? heading(de)
        : key === 'football'
          ? fm.title
          : key === 'tariff'
            ? t.tariff.title
            : key === 'promos'
              ? promos.nav
              : key === 'postDisplay'
                ? postDisplay.title
                : key === 'avatars'
                  ? avatars.title
                  : key === 'wishlist'
                    ? wishes.title
                    : key === 'goal'
                      ? goals.section
                      : key === 'highlights'
                        ? highlights.title
                        : t[key];
  const groups = menu(data);
  const every = groups.flatMap((g) => g.items);
  const item = (entry: Item): NavItem => ({
    ...entry,
    name: nameOf(entry.key),
    news: entry.key === 'inbox' && unread ? t.unread : undefined,
  });
  const parts = groups.flatMap(({ group, items }): NavPart[] =>
    // Für einen einzigen Punkt lohnt sich keine Kategorie.
    group && items.length > 1
      ? [{ key: group, icon: GROUP_ICONS[group], name: t.groups[group], items: items.map(item) }]
      : items.map(item),
  );
  parts.push({ key: 'help-center', icon: 'help', name: t.helpCenter, href: data.helpUrl });
  // Ein Teammitglied hat wenige Punkte, darum steht bei ihm alles offen.
  const openAtFirst = user.team ? Object.keys(GROUP_ICONS) : ['contents'];
  const dock = (user.team ? every : DOCK.flatMap((key) => every.find((entry) => entry.key === key) ?? []))
    .slice(0, DOCK_SIZE)
    .map(item);
  const docked = (key: string) => dock.some((entry) => entry.key === key);
  const rest = parts.filter((part) => 'items' in part || !docked(part.key));
  return (
    <div className="studio" data-rail={state.rail || undefined}>
      <Side
        label={t.nav}
        parts={parts}
        view={view}
        openAtFirst={openAtFirst}
        top={
          !user.team && (
            <>
              <Views view="studio" />
              <Flyout className="rail-only" icon="eye" name={area.views} count={3}>
                <ViewLinks view="studio" />
              </Flyout>
            </>
          )
        }
        search={
          <button
            type="button"
            className="nav-item find-open"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
            data-tip={searchKeys ? `${find.open} (${searchKeys})` : find.open}
            onClick={() => setSearch(true)}
          >
            <Icon name="search" />
            <span className="nav-name">{find.open}</span>
            {searchKeys && <kbd aria-hidden="true">{searchKeys}</kbd>}
          </button>
        }
        foot={
          <div className="side-foot" data-tip={`${creator.name}, ${status}`}>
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
              <small>{status}</small>
            </span>
            {!user.team && <NoticeBell initial={data.notices} zone={user.time_zone} />}
          </div>
        }
      />
      <main id="inhalt">
        {back && (
          <Link className="trail" href={back.href}>
            <Icon name="back" size={18} />
            {back.label}
          </Link>
        )}
        <div className="heading">
          <h1>
            {title ?? nameOf(view)}
            {ITEMS[view].beta && <BetaBadge />}
          </h1>
          {beside}
          <div className="heading-actions">
            {actions}
            {createMenu === undefined ? <CreateMenu primary /> : createMenu}
          </div>
        </div>
        {children}
      </main>
      {overlay}
      <nav className="dock" aria-label={t.nav}>
        {dock.map((entry) => (
          <NavLink key={entry.key} item={entry} view={view} />
        ))}
        <button
          type="button"
          className={!docked(view) ? 'nav-item here' : 'nav-item'}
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
          <nav
            className="more-list"
            aria-label={t.more}
            onClick={({ target }) => {
              if (!(target as Element).closest('.nav-group')) setMore(false);
            }}
          >
            <button type="button" className="nav-item" aria-haspopup="dialog" onClick={() => setSearch(true)}>
              <Icon name="search" />
              {find.open}
            </button>
            <NavParts parts={rest} view={view} openAtFirst={openAtFirst} />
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
