'use client';
import { INBOX_FILTERS, type InboxFilter } from '@aera/core/inbox';
import { addDays, toLocal } from '@aera/core/time';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { inboxPath, type InboxPage, type Side } from '@/lib/inbox';
import { postDate, shortDay } from '@/lib/post-time';
import { useRealtime } from '@/lib/realtime';
import type { Conversation, Page } from '@/lib/types';
import { initials } from '../creator-page';
import { useLocale, useMessages } from '../i18n';
import { InboxSync, InboxSyncContext } from './inbox-sync';
import { NewGroup } from './group-editor';
import { Icon } from '../icons';

/** Die letzten beiden braucht nur, wer bezahlte Nachrichten annimmt. */
const PAID_FILTERS: InboxFilter[] = ['paid', 'due_soon'];
const FIRST = 25;

/** Name und Bild des Gegenübers. */
export function useOther(side: Side) {
  const t = useMessages().inbox;
  return ({ creator, fan_name, fan_avatar }: Conversation) =>
    side === 'fan'
      ? { name: creator.name, image: creator.avatar && imagePath(creator.avatar) }
      : { name: fan_name || t.nameless, image: fan_avatar && imagePath(fan_avatar) };
}
export const Face = ({ name, image }: { name: string; image: string | null }) => (
  <span className="face" aria-hidden="true">
    {image ? <img src={image} alt="" /> : initials(name)}
  </span>
);

/** «14:05», «Gestern» oder ein Datum, in der Zeitzone des Kontos. */
export function useDay(zone: string) {
  const t = useMessages().inbox;
  const locale = useLocale();
  return (at: string, withToday = true) => {
    const { day, time } = toLocal(at, zone);
    const today = toLocal(new Date(), zone).day;
    if (day === today) return withToday ? t.today : time;
    return day === addDays(today, -1) ? t.yesterday : postDate(at, zone, locale);
  };
}

/** Liste der Gespräche, daneben das gewählte. Auf dem Handy ersetzt das Gespräch die Liste. */
export function Inbox({
  side,
  initial,
  zone,
  tools,
  paid,
  canCreate,
  empty,
  children,
}: {
  side: Side;
  /** Erste Seite aller Gespräche. */
  initial: InboxPage;
  canCreate?: boolean;
  zone: string;
  tools?: React.ReactNode;
  /** Nimmt bezahlte Nachrichten an. */
  paid?: boolean;
  /** Steht unter der leeren Liste. */
  empty?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useMessages().inbox;
  const { id } = useParams<{ id?: string[] }>();
  const chosen = id?.join('/');
  const search = useSearchParams().get('filter');
  const groupsOnly = search === 'groups';
  const filter: InboxFilter = INBOX_FILTERS.find((key) => key === search) ?? 'all';
  const [list, setList] = useState<{ filter: InboxFilter; page: InboxPage }>({
    filter: 'all',
    page: initial,
  });
  const [failed, setFailed] = useState(false);
  const other = useOther(side);
  const dayOf = useDay(zone);
  const locale = useLocale();
  const path = inboxPath[side];
  const shown = list.filter === filter ? list.page : null;
  const latest = useRef(0);

  const load = useCallback(
    async (wanted: InboxFilter, limit: number) => {
      const turn = ++latest.current;
      try {
        const page = await api<InboxPage>(
          'GET',
          `/conversations?as=${side}&filter=${wanted}&limit=${limit}&groups=1`,
        );
        // Nur die jüngste Anfrage zählt, sonst überholt eine alte Antwort die neue.
        if (turn !== latest.current) return;
        setList({ filter: wanted, page });
        setFailed(false);
      } catch {
        if (turn === latest.current) setFailed(true);
      }
    },
    [side],
  );
  useEffect(() => {
    if (list.filter !== filter) void load(filter, FIRST);
  }, [filter, list.filter, load]);

  // Die Meldung wartet kurz. Wer in dieser Zeit den Filter wechselt, soll den neuen geladen bekommen.
  const current = useRef(filter);
  useEffect(() => {
    current.current = filter;
  }, [filter]);
  const soon = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Mit dem Filter wechselt auch die Liste: Ein geplantes Laden des alten würde das neue verdrängen.
  useEffect(() => () => clearTimeout(soon.current), [filter]);
  useRealtime(() => {
    clearTimeout(soon.current);
    soon.current = setTimeout(
      () => void load(current.current, Math.min(100, Math.max(FIRST, shown?.items.length ?? 0))),
      150,
    );
  });

  const more = async (cursor: string) => {
    const turn = latest.current;
    try {
      const page = await api<Page<Conversation>>(
        'GET',
        `/conversations?as=${side}&filter=${filter}&cursor=${cursor}`,
      );
      if (turn !== latest.current) return;
      setList((old) => ({
        filter,
        page: { ...old.page, items: [...old.page.items, ...page.items], next_cursor: page.next_cursor },
      }));
    } catch {
      setFailed(true);
    }
  };

  const groups = shown?.groups ?? [];
  const query = groupsOnly ? '?filter=groups' : filter === 'all' ? '' : `?filter=${filter}`;
  return (
    <div className={chosen ? 'inbox chosen' : 'inbox'}>
      <InboxSync />
      <section className="inbox-list" aria-label={t.list}>
        {(side === 'creator' || groups.length > 0 || groupsOnly) && (
          <div className="inbox-top">
            {canCreate && <NewGroup />}
            <nav className="segments scroll" aria-label={t.filter}>
              {(['all', 'groups', ...INBOX_FILTERS.slice(1)] as const)
                .filter(
                  (key) =>
                    key === 'all' ||
                    key === 'groups' ||
                    (side === 'creator' && (paid || key === filter || !PAID_FILTERS.includes(key))),
                )
                .map((key) => (
                  <Link
                    key={key}
                    href={`${path}${chosen ? `/${chosen}` : ''}${key === 'all' ? '' : `?filter=${key}`}`}
                    aria-current={key === (groupsOnly ? 'groups' : filter) ? 'page' : undefined}
                  >
                    {key === 'groups' ? t.groups.title : t.filters[key]}
                  </Link>
                ))}
            </nav>
            {tools}
          </div>
        )}
        <div className="inbox-rows">
          {failed && (
            <div className="nothing" role="alert">
              <p>{t.loadFailed}</p>
              <button type="button" className="btn small" onClick={() => void load(filter, FIRST)}>
                {t.retry}
              </button>
            </div>
          )}
          {groups.length > 0 && (
            <ul className="group-rows" aria-label={t.groups.title}>
              {groups.map((group) => {
                const url = 'gruppe/' + group.id;
                const unread = group.unread > 0 && !group.muted;
                return (
                  <li key={group.id}>
                    <Link
                      className={unread ? 'talk new' : 'talk'}
                      aria-current={chosen === url ? 'page' : undefined}
                      href={path + '/' + url + query}
                      prefetch={false}
                    >
                      <span className="group-icon" aria-hidden="true">
                        {group.icon}
                      </span>
                      <span className="talk-text">
                        <strong>{group.name}</strong>
                        <small>
                          {group.invited
                            ? t.groups.pending + ' · ' + group.creator
                            : group.deleted
                              ? t.groups.deleted
                              : group.encrypted
                                ? t.groups.encrypted
                                : (group.body ?? (group.seq ? t.onlyFiles : group.creator))}
                        </small>
                      </span>
                      <span className="talk-side">
                        <time suppressHydrationWarning dateTime={group.updated_at}>
                          {dayOf(group.updated_at, false)}
                        </time>
                        {group.muted ? (
                          <small>{t.groups.muted}</small>
                        ) : unread ? (
                          <span className="group-count">
                            <span className="vh">{t.unread} </span>
                            {group.unread}
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {groupsOnly && shown && !groups.length && <p className="nothing">{t.groups.empty}</p>}
          {!groupsOnly && shown && shown.items.length > 0 && (
            <ul>
              {shown.items.map((item) => {
                const { name, image } = other(item);
                const last = item.last_message;
                const own = last && last.from_creator === (side === 'creator');
                return (
                  <li key={item.id}>
                    <Link
                      href={`${path}/${item.id}${query}`}
                      className={item.unread ? 'talk new' : 'talk'}
                      aria-current={item.id === chosen ? 'page' : undefined}
                    >
                      <Face name={name} image={image} />
                      <span className="talk-text">
                        <strong>{name}</strong>
                        <small>
                          {own && `${t.you} `}
                          {last && (last.seal ? t.groups.encrypted : (last.body ?? t.onlyFiles))}
                        </small>
                      </span>
                      <span className="talk-side">
                        {last && (
                          <time dateTime={last.created_at} suppressHydrationWarning>
                            {dayOf(last.created_at, false)}
                          </time>
                        )}
                        {item.blocked ? (
                          <span className="tag calm">{t.blocked}</span>
                        ) : (
                          <span className="talk-marks">
                            {side === 'creator' && item.next_reply_due_at && (
                              <span className="tag">
                                <span className="vh">{t.due} </span>
                                {t.dueBy(shortDay(item.next_reply_due_at, zone, locale))}
                              </span>
                            )}
                            {item.unread && (
                              <i className="news">
                                <span className="vh">{t.unread}</span>
                              </i>
                            )}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {!groupsOnly && shown?.next_cursor && (
            <button type="button" className="btn small more" onClick={() => void more(shown.next_cursor!)}>
              {t.more}
            </button>
          )}
          {!groupsOnly && shown && !groups.length && !shown.items.length && !failed && (
            <div className="nothing">
              <p>{side === 'fan' ? t.fanNone : t.none[filter]}</p>
              {filter === 'all' && empty}
            </div>
          )}
        </div>
      </section>
      <section className="inbox-talk">
        <InboxSyncContext value={true}>{children}</InboxSyncContext>
      </section>
    </div>
  );
}

/** Rechte Seite, solange kein Gespräch gewählt ist. */
export function NoTalk() {
  return (
    <div className="no-talk">
      <Icon name="inbox" size={26} />
      <p>{useMessages().inbox.choose}</p>
    </div>
  );
}
