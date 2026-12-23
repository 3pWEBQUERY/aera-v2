'use client';
import Link from 'next/link';
import type { User } from '@/lib/types';
import { Brand } from '../brand';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';

const ITEMS = [
  { key: 'reports', href: '/admin/meldungen', icon: 'inbox' },
  { key: 'creators', href: '/admin/creator', icon: 'community' },
  { key: 'actions', href: '/admin/massnahmen', icon: 'lock' },
  { key: 'support', href: '/admin/support', icon: 'person', admin: true },
  { key: 'log', href: '/admin/protokoll', icon: 'clock', admin: true },
] as const satisfies { key: string; href: string; icon: IconName; admin?: true }[];
export type AdminView = (typeof ITEMS)[number]['key'];

/** Rahmen wie im Studio: Seitenleiste, auf dem Handy eine untere Leiste. */
export function AdminShell({
  user,
  view,
  title,
  children,
}: {
  user: User;
  view: AdminView;
  title?: string;
  children: React.ReactNode;
}) {
  const t = useMessages().admin;
  const isAdmin = user.roles.includes('admin');
  const name = user.display_name ?? user.email;
  const role = t.role[isAdmin ? 'admin' : 'moderator'];
  const links = ITEMS.filter((item) => isAdmin || !('admin' in item)).map(({ key, href, icon }) => (
    <Link key={key} href={href} className="nav-item" aria-current={key === view ? 'page' : undefined}>
      <Icon name={icon} />
      {t[key]}
    </Link>
  ));
  return (
    <div className="studio admin">
      <header className="side">
        <Brand />
        <nav className="side-nav" aria-label={t.nav}>
          {links}
        </nav>
        <Link className="nav-item side-foot" href="/konto" aria-label={`${t.account}: ${name} ${role}`}>
          <Icon name="person" />
          <span>
            <strong>{name}</strong> <small>{role}</small>
          </span>
        </Link>
      </header>
      <main id="inhalt">
        <div className="heading">
          <h1>{title ?? t[view]}</h1>
        </div>
        {children}
      </main>
      <nav className="dock" aria-label={t.nav}>
        {links}
      </nav>
    </div>
  );
}

/** Vor und zurück in langen Listen. `path` darf schon eine Auswahl enthalten. */
export function Pager({ path, next, paged }: { path: string; next: string | null; paged: boolean }) {
  const t = useMessages().admin;
  if (!next && !paged) return null;
  return (
    <nav className="pager" aria-label={t.older}>
      {paged && (
        <Link className="btn" href={path}>
          {t.first}
        </Link>
      )}
      {next && (
        <Link className="btn" href={`${path}${path.includes('?') ? '&' : '?'}cursor=${next}`}>
          {t.older}
        </Link>
      )}
    </nav>
  );
}
