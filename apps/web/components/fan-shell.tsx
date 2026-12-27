import Link from 'next/link';
import type { ReactNode } from 'react';
import { imagePath } from '@/lib/images';
import { unreadPath, hasUnread, type InboxPage } from '@/lib/inbox';
import { MEMBER_HOME } from '@/lib/paths';
import { getLocale, getMessages, marketActivity, serverApi } from '@/lib/server';
import type { NoticePage } from '@/lib/community';
import type { User } from '@/lib/types';
import { BetaBadge } from './beta-badge';
import { Brand } from './brand';
import { LanguageSwitch } from './i18n';
import { initials } from './creator-page';
import { Icon, type IconName } from './icons';
import { FanHero } from './fan-hero';
import { NoticeBell } from './fan-notices';
import { FanUnread } from './inbox/fan-unread';

export type FanView =
  | 'football'
  | 'partnerships'
  | 'pass'
  | 'home'
  | 'discover'
  | 'library'
  | 'inbox'
  | 'memberships'
  | 'purchases'
  | 'requests'
  | 'calls'
  | 'refer'
  | 'account'
  | 'notices';
/** Bereiche der Fans. Einer kommt erst dazu, wenn es ihn gibt. */
const ITEMS: { key: Exclude<FanView, 'notices'>; href: string; icon: IconName }[] = [
  { key: 'home', href: MEMBER_HOME, icon: 'home' },
  { key: 'discover', href: '/entdecken', icon: 'discover' },
  { key: 'football', href: '/mein-heft', icon: 'target' },
  { key: 'pass', href: '/fan-pass', icon: 'card' },
  { key: 'library', href: '/bibliothek', icon: 'library' },
  { key: 'inbox', href: '/postfach', icon: 'inbox' },
  { key: 'memberships', href: '/mitgliedschaften', icon: 'card' },
  { key: 'purchases', href: '/kaeufe', icon: 'receipt' },
  { key: 'requests', href: '/anfragen', icon: 'smile' },
  { key: 'partnerships', href: '/kooperationen', icon: 'community' },
  { key: 'calls', href: '/calls', icon: 'camera' },
  { key: 'refer', href: '/empfehlen', icon: 'share' },
  { key: 'account', href: '/konto', icon: 'person' },
];

/** Auf dem Handy teilen sich diese Bereiche einen Platz in der unteren Leiste und haben oben eine Auswahl. */
const OWNED: FanView[] = [
  'pass',
  'football',
  'library',
  'memberships',
  'purchases',
  'requests',
  'calls',
  'refer',
];
const isBeta = (view: FanView) => view === 'football' || view === 'calls';

/** Rahmen des Fan-Bereichs: Seitenleiste wie im Studio, auf dem Handy eine untere Leiste. */
export async function FanShell({
  view,
  user,
  title,
  intro,
  actions,
  children,
}: {
  view: FanView;
  user: User;
  /** Überschrift, falls sie vom Namen des Bereichs abweicht. */
  title?: string;
  intro?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [messages, unread, notices, football, activity] = await Promise.all([
    getMessages(),
    serverApi<InboxPage>(unreadPath('fan')),
    serverApi<NoticePage>('/community-notices?limit=1'),
    serverApi<{ enabled: boolean }>('/fm/index?status=1', 'null'),
    user.team ? null : marketActivity(),
  ]);
  const t = {
    ...messages.library,
    pass: 'Fan-Pass',
    partnerships: (await getLocale()) === 'de' ? 'Kooperationen' : 'Partnerships',
    football: messages.fm.mine,
  };
  const items = ITEMS.filter((i) => i.key !== 'football' || football?.enabled);
  const link = (item: (typeof ITEMS)[number], here = item.key === view) => (
    <Link key={item.key} href={item.href} className="nav-item" aria-current={here ? 'page' : undefined}>
      <Icon name={item.icon} />
      {t[item.key]}
      {isBeta(item.key) && <BetaBadge decorative />}
      {item.key === 'partnerships' && (activity?.brand || activity?.creator) && (
        <i className="news">
          <span className="vh">{messages.inbox.unread}</span>
        </i>
      )}
      {item.key === 'inbox' && <FanUnread initial={hasUnread(unread)} />}
    </Link>
  );
  const heading = title ?? (
    <>
      {view === 'notices' ? messages.forum.notices.title : t[view]}
      {isBeta(view) && <BetaBadge />}
    </>
  );
  const bell = <NoticeBell initial={notices?.unread ?? 0} here={view === 'notices'} />;
  const name = user.display_name ?? user.email;
  /** Dorthin, wo diese Person arbeitet. Wer eine Seite und ein Team hat, wechselt im Studio. */
  const way: { href: string; icon: IconName; name: string } = user.team
    ? { href: '/studio', icon: 'page', name: user.team.name }
    : user.creator_id
      ? { href: '/seite', icon: 'page', name: t.page }
      : user.team_count > 0
        ? { href: '/team', icon: 'community', name: messages.team.teams }
        : { href: '/start', icon: 'page', name: t.createPage };
  return (
    <div className="studio fan">
      <header className="side">
        <Brand />
        <nav className="side-nav" aria-label={t.nav}>
          {items.map((item) => link(item))}
          <LanguageSwitch className="nav-item" />
        </nav>
        <Link className="btn small fan-page" href={way.href}>
          <Icon name={way.icon} size={18} />
          {way.name}
        </Link>
        <div className="side-foot">
          <span className="face" aria-hidden="true">
            {user.avatar ? <img src={imagePath(user.avatar)} alt="" /> : initials(name)}
          </span>
          <span>
            <strong>{name}</strong>
            {user.display_name && <small>{user.email}</small>}
          </span>
        </div>
      </header>
      <main id="inhalt" data-fan={intro ? view : undefined}>
        {OWNED.includes(view) && (
          <nav className="segments owned" aria-label={t.owned}>
            {items
              .filter((item) => OWNED.includes(item.key))
              .map((item) => (
                <Link key={item.key} href={item.href} aria-current={item.key === view ? 'page' : undefined}>
                  {t[item.key]}
                  {isBeta(item.key) && <BetaBadge decorative />}
                </Link>
              ))}
          </nav>
        )}
        {intro ? (
          <FanHero view={view} title={heading} intro={intro} bell={bell}>
            {actions}
          </FanHero>
        ) : (
          <div className="heading">
            <h1>{heading}</h1>
            <div className="heading-actions">
              {actions}
              {bell}
            </div>
          </div>
        )}
        {children}
      </main>
      <nav className="dock" aria-label={t.nav}>
        {items
          .filter((item) => item.key === 'library' || !OWNED.includes(item.key))
          .map((item) => link(item, item.key === view || (item.key === 'library' && OWNED.includes(view))))}
      </nav>
    </div>
  );
}
