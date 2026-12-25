'use client';
import Link from 'next/link';
import { meetingTime } from '@/lib/post-time';
import type { GroupSession } from '@/lib/types';
import { CreatorFace } from '../creator-face';
import { useLocale, useMessages } from '../i18n';

const TONES: Record<GroupSession['status'], string> = {
  draft: 'calm',
  published: 'plan',
  completed: 'calm',
  missed: 'warn',
  canceled: 'calm',
};
/** Stand der Session, bei Fans jener ihres Platzes. */
export function GroupTag({ session }: { session: GroupSession }) {
  const { groups: t, calls } = useMessages();
  const { seat, status } = session;
  if (seat)
    return (
      <span className={`tag ${{ booked: 'plan', missed: 'warn' }[seat.status as string] ?? 'calm'}`}>
        {calls.status[seat.status]}
      </span>
    );
  return <span className={`tag ${TONES[status]}`}>{t.status[status]}</span>;
}

function GroupRows({ sessions, zone, label }: { sessions: GroupSession[]; zone: string; label: string }) {
  const { groups: t, calls } = useMessages();
  const locale = useLocale();
  return (
    <section className="panel" aria-label={label}>
      <ul>
        {sessions.map((session) => {
          const mine = session.side === 'creator';
          const facts = [
            meetingTime(session.starts_at, zone, locale),
            mine
              ? t.taken(session.seats - session.seats_left, session.seats)
              : calls.fan.with(session.creator.name),
            calls.duration(session.minutes),
          ];
          return (
            <li className="post-row" key={session.id}>
              <Link
                className="post-open"
                href={mine ? `/studio/calls/gruppen/${session.id}` : `/calls/gruppe/${session.id}`}
              >
                {!mine && <CreatorFace creator={session.creator} />}
                <span className="post-info">
                  <strong>{session.title}</strong>
                  <small suppressHydrationWarning>{facts.join(' · ')}</small>
                </span>
                <GroupTag session={session} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Anstehende Gruppen-Sessions zuerst, darunter die vergangenen. `param` trägt den Ort in der Liste. */
export function GroupLists({
  open,
  done,
  paged,
  older,
  zone,
  path,
  param = 'cursor',
}: {
  open: GroupSession[];
  done: GroupSession[];
  paged: boolean;
  older: string | null;
  zone: string;
  path: string;
  param?: string;
}) {
  const { groups: t, calls } = useMessages();
  return (
    <>
      {!paged && open.length > 0 && (
        <section className="group" aria-labelledby="groups-open">
          <h2 id="groups-open">{t.title}</h2>
          <GroupRows sessions={open} zone={zone} label={t.title} />
        </section>
      )}
      {done.length > 0 && (
        <section className="group" aria-labelledby="groups-done">
          <h2 id="groups-done">{t.past}</h2>
          <GroupRows sessions={done} zone={zone} label={t.past} />
        </section>
      )}
      {(older || paged) && (
        <nav className="pager" aria-label={t.past}>
          {paged && (
            <Link className="btn" href={path}>
              {calls.newest}
            </Link>
          )}
          {older && (
            <Link className="btn" href={`${path}?${param}=${encodeURIComponent(older)}`}>
              {calls.older}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
