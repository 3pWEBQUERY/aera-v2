'use client';
import Link from 'next/link';
import { postTime } from '@/lib/post-time';
import type { AdminReport, User } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { AdminShell, Pager } from './shell';

const PATH = '/admin/meldungen';
const CLOSED = `${PATH}?stand=erledigt`;

/** Warteschlange der Meldungen, die dringendste zuerst (A-3). */
export function Reports({
  user,
  items,
  next_cursor,
  closed,
  paged,
  now,
}: {
  user: User;
  items: AdminReport[];
  next_cursor: string | null;
  closed: boolean;
  paged: boolean;
  now: number;
}) {
  const { admin: t, report: r } = useMessages();
  const locale = useLocale();
  return (
    <AdminShell user={user} view="reports">
      <section className="panel" aria-label={t.reports}>
        <div className="topline">
          <nav className="segments" aria-label={t.filter}>
            <Link href={PATH} aria-current={closed ? undefined : 'page'}>
              {t.open}
            </Link>
            <Link href={CLOSED} aria-current={closed ? 'page' : undefined}>
              {t.closed}
            </Link>
          </nav>
        </div>
        {items.length ? (
          <ul>
            {items.map((item) => {
              const late = !closed && Date.parse(item.due_at) < now;
              return (
                <li key={item.id} className="post-row">
                  <Link className="post-open" href={`${PATH}/${item.id}`}>
                    <span className="post-info">
                      <strong>{t.categories[item.category]}</strong>
                      <small>
                        {item.target ? r.target[item.target_type](item.target.title) : t.gone}
                        {item.target?.creator_name &&
                          item.target_type !== 'creator' &&
                          ` ${t.by(item.target.creator_name)}`}
                      </small>
                      {!closed && <small>{t.due(postTime(item.due_at, user.time_zone, locale))}</small>}
                    </span>
                  </Link>
                  {late ? (
                    <span className="tag warn">{t.overdue}</span>
                  ) : (
                    <span className={item.status === 'open' ? 'tag plan' : 'tag calm'}>
                      {t.status[item.status]}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="nothing">{closed ? t.noneClosed : t.noneOpen}</p>
        )}
      </section>
      <Pager path={closed ? CLOSED : PATH} next={next_cursor} paged={paged} />
    </AdminShell>
  );
}
