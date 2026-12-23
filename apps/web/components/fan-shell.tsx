import Link from 'next/link';
import type { ReactNode } from 'react';
import { unreadPath } from '@/lib/inbox';
import { getMessages, serverApi } from '@/lib/server';
import type { Conversation, Page, User } from '@/lib/types';
import { Brand } from './brand';
import { initials } from './creator-page';
import { Icon, type IconName } from './icons';
import { FanUnread } from './inbox/fan-unread';

export type FanView = 'library' | 'inbox' | 'memberships' | 'purchases' | 'account';
/** Bereiche der Fans. Einer kommt erst dazu, wenn es ihn gibt. */
const ITEMS: { key: FanView; href: string; icon: IconName }[] = [
  { key: 'library', href: '/bibliothek', icon: 'library' },
  { key: 'inbox', href: '/postfach', icon: 'inbox' },
  { key: 'memberships', href: '/mitgliedschaften', icon: 'card' },
  { key: 'purchases', href: '/kaeufe', icon: 'receipt' },
  { key: 'account', href: '/konto', icon: 'person' },
];

/** Rahmen des Fan-Bereichs: Seitenleiste wie im Studio, auf dem Handy eine untere Leiste. */
export async function FanShell({
  view,
  user,
  title,
  actions,
  children,
}: {
  view: FanView;
  user: User;
  /** Überschrift, falls sie vom Namen des Bereichs abweicht. */
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [messages, unread] = await Promise.all([
    getMessages(),
    serverApi<Page<Conversation>>(unreadPath('fan')),
  ]);
  const t = messages.library;
  const links = ITEMS.map((item) => (
    <Link
      key={item.key}
      href={item.href}
      className="nav-item"
      aria-current={item.key === view ? 'page' : undefined}
    >
      <Icon name={item.icon} />
      {t[item.key]}
      {item.key === 'inbox' && <FanUnread initial={Boolean(unread?.items.length)} />}
    </Link>
  ));
  const name = user.display_name ?? user.email;
  return (
    <div className="studio fan">
      <header className="side">
        <Brand />
        <nav className="side-nav" aria-label={t.nav}>
          {links}
        </nav>
        {user.creator_id && (
          <Link className="btn small fan-page" href="/seite">
            <Icon name="page" size={18} />
            {t.page}
          </Link>
        )}
        <div className="side-foot">
          <span className="face" aria-hidden="true">
            {initials(name)}
          </span>
          <span>
            <strong>{name}</strong>
            {user.display_name && <small>{user.email}</small>}
          </span>
        </div>
      </header>
      <main id="inhalt">
        <div className="heading">
          <h1>{title ?? t[view]}</h1>
          {actions && <div className="heading-actions">{actions}</div>}
        </div>
        {children}
      </main>
      <nav className="dock" aria-label={t.nav}>
        {links}
      </nav>
    </div>
  );
}
