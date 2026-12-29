'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { User } from '@/lib/types';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { NavLink, NavParts, Side, useSidebar, type NavItem, type NavPart } from '../sidebar';

const ITEMS = [
  { key: 'reports', href: '/admin/meldungen', group: 'review', icon: 'inbox' },
  { key: 'uploads', href: '/admin/uploads', group: 'review', icon: 'eye' },
  { key: 'actions', href: '/admin/massnahmen', group: 'review', icon: 'lock' },
  { key: 'creators', href: '/admin/creator', group: 'users', icon: 'community' },
  { key: 'accounts', href: '/admin/konten', group: 'users', icon: 'person', admin: true },
  { key: 'pilot', href: '/admin/pilot', group: 'users', icon: 'target', admin: true },
  { key: 'support', href: '/admin/support', group: 'users', icon: 'help', admin: true },
  { key: 'payments', href: '/admin/zahlungen', group: 'operations', icon: 'tips', admin: true },
  { key: 'metrics', href: '/admin/kennzahlen', group: 'operations', icon: 'poll', admin: true },
  { key: 'ai', href: '/admin/ki', group: 'operations', icon: 'bulb', admin: true },
  { key: 'platform', href: '/admin/plattform', group: 'operations', icon: 'settings', admin: true },
  { key: 'server', href: '/admin/server', group: 'operations', icon: 'device', admin: true },
  { key: 'log', href: '/admin/protokoll', group: 'operations', icon: 'clock', admin: true },
] as const satisfies { key: string; href: string; group: GroupKey; icon: IconName; admin?: true }[];
type GroupKey = keyof typeof GROUPS;
const GROUPS = { review: 'inbox', users: 'community', operations: 'settings' } as const satisfies Record<
  string,
  IconName
>;
export type AdminView = (typeof ITEMS)[number]['key'];
/** Auf dem Handy stehen diese neben «Mehr». */
const DOCK: string[] = ['reports', 'creators', 'accounts', 'uploads'] satisfies AdminView[];
const DOCK_SIZE = 4;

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
  const { state } = useSidebar();
  const allowed = ITEMS.filter((item) => isAdmin || !('admin' in item));
  const item = ({ key, href, icon }: (typeof ITEMS)[number]): NavItem => ({ key, href, icon, name: t[key] });
  const groups = Object.keys(GROUPS) as GroupKey[];
  const parts = groups.flatMap((key): NavPart[] => {
    const items = allowed.filter(({ group }) => group === key).map(item);
    return items.length > 1 ? [{ key, icon: GROUPS[key], name: t.groups[key], items }] : items;
  });
  // Was nicht für alle da ist, macht unten Platz für den nächsten Punkt.
  const dock = [
    ...DOCK.flatMap((key) => allowed.find((entry) => entry.key === key) ?? []),
    ...allowed.filter(({ key }) => !DOCK.includes(key)),
  ]
    .slice(0, DOCK_SIZE)
    .map(item);
  const docked = (key: string) => dock.some((entry) => entry.key === key);
  return (
    <div className="studio admin" data-rail={state.rail || undefined}>
      <Side
        label={t.nav}
        parts={parts}
        view={view}
        openAtFirst={groups}
        foot={
          <Link
            className="nav-item side-foot"
            href="/konto"
            aria-label={`${t.account}: ${name} ${role}`}
            data-tip={`${name}, ${role}`}
          >
            <Icon name="person" />
            <span>
              <strong>{name}</strong> <small>{role}</small>
            </span>
          </Link>
        }
      />
      <main id="inhalt">
        <div className="heading">
          <h1>{title ?? t[view]}</h1>
          {action}
        </div>
        {children}
      </main>
      <nav className="dock" aria-label={t.nav}>
        {dock.map((entry) => (
          <NavLink key={entry.key} item={entry} view={view} />
        ))}
        {allowed.length > DOCK_SIZE && (
          <button
            type="button"
            className={!docked(view) ? 'nav-item here' : 'nav-item'}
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
          <nav
            className="more-list"
            aria-label={t.more}
            onClick={({ target }) => {
              if (!(target as Element).closest('.nav-group')) setMore(false);
            }}
          >
            <NavParts parts={parts} view={view} openAtFirst={groups} />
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
