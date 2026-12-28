import Link from 'next/link';
import type { ReactNode } from 'react';
import { imagePath } from '@/lib/images';
import { unreadPath, hasUnread, type InboxPage } from '@/lib/inbox';
import { getMessages, marketActivity, serverApi } from '@/lib/server';
import type { NoticePage } from '@/lib/community';
import type { User } from '@/lib/types';
import { BetaBadge } from './beta-badge';
import { FanNavigation } from './fan-navigation';
import { initials } from './creator-page';
import { Icon, type IconName } from './icons';
import { FanHero } from './fan-hero';
import { NoticeBell } from './fan-notices';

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
    football: messages.fm.mine,
  };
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
    <FanNavigation
      view={view}
      football={!!football?.enabled}
      unread={hasUnread(unread)}
      partnerships={!!(activity?.brand || activity?.creator)}
      name={name}
      avatar={
        <span className="face" aria-hidden="true">
          {user.avatar ? <img src={imagePath(user.avatar)} alt="" /> : initials(name)}
        </span>
      }
      workspace={
        <Link className="btn small fan-page" href={way.href}>
          <Icon name={way.icon} size={18} />
          {way.name}
        </Link>
      }
    >
      <main id="inhalt" data-fan={intro ? view : undefined}>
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
    </FanNavigation>
  );
}
