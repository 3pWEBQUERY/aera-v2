'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { User } from '@/lib/types';
import { Brand } from '../brand';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';

const ITEMS = [
  { key: 'reports', href: '/admin/meldungen', icon: 'inbox' },
  { key: 'creators', href: '/admin/creator', icon: 'community' },
  { key: 'accounts', href: '/admin/konten', icon: 'person', admin: true },
  { key: 'uploads', href: '/admin/uploads', icon: 'eye' },
  { key: 'actions', href: '/admin/massnahmen', icon: 'lock' },
  { key: 'support', href: '/admin/support', icon: 'help', admin: true },
  { key: 'payments', href: '/admin/zahlungen', icon: 'tips', admin: true },
  { key: 'metrics', href: '/admin/kennzahlen', icon: 'poll', admin: true },
  { key: 'platform', href: '/admin/plattform', icon: 'settings', admin: true },
  { key: 'server', href: '/admin/server', icon: 'device', admin: true },
  { key: 'log', href: '/admin/protokoll', icon: 'clock', admin: true },
] as const satisfies { key: string; href: string; icon: IconName; admin?: true }[];
export type AdminView = (typeof ITEMS)[number]['key'];
/** So viele Punkte haben auf dem Handy neben «Mehr» Platz. */
const DOCK = 4;

/** Rahmen wie im Studio: Seitenleiste, auf dem Handy eine untere Leiste. */
export function AdminShell({
  user,
  view,
  title,
  action,
  children,
}: {
  user: User;
  view: AdminView;
  title?: string;
  /** Steht neben der Überschrift. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useMessages().admin;
  const isAdmin = user.roles.includes('admin');
  const name = user.display_name ?? user.email;
  const role = t.role[isAdmin ? 'admin' : 'moderator'];
  const [more, setMore] = useState(false);
  const items = ITEMS.filter((item) => isAdmin || !('admin' in item));
  const rest = items.slice(DOCK);
  const link = ({ key, href, icon }: (typeof ITEMS)[number]) => (
    <Link key={key} href={href} className="nav-item" aria-current={key === view ? 'page' : undefined}>
      <Icon name={icon} />
      {t[key]}
    </Link>
  );
  return (
    <div className="studio admin">
      <header className="side">
        <Brand />
        <nav className="side-nav" aria-label={t.nav}>
          {items.map(link)}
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
          {action}
        </div>
        {children}
      </main>
      <nav className="dock" aria-label={t.nav}>
        {items.slice(0, DOCK).map(link)}
        {rest.length > 0 && (
          <button
            type="button"
            className={rest.some((item) => item.key === view) ? 'nav-item here' : 'nav-item'}
            aria-haspopup="dialog"
            onClick={() => setMore(true)}
          >
            <Icon name="more" />
            {t.more}
          </button>
        )}
      </nav>
      {more && (
        <Dialog title={t.more} onClose={() => setMore(false)}>
          <nav className="more-list" aria-label={t.more} onClick={() => setMore(false)}>
            {rest.map(link)}
          </nav>
        </Dialog>
      )}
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
