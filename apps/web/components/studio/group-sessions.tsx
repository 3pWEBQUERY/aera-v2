'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { meetingTime, postDate } from '@/lib/post-time';
import type { GroupSeat, GroupSession } from '@/lib/types';
import { useArea } from '../area/area';
import { Blank } from '../area/sections';
import { Confirm } from '../area/sheet';
import { GroupLists, GroupTag } from '../calls/group-lists';
import { RoomLink, Told } from '../calls/parts';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { CallTabs, GROUPS } from './calls';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';

/** Gruppen-Sessions des Creators, die nächste zuoberst (D-8). */
export function GroupSessions({
  open,
  done,
  older,
  paged,
}: {
  open: GroupSession[];
  done: GroupSession[];
  older: string | null;
  paged: boolean;
}) {
  const { calls, groups } = useMessages();
  const t = groups.studio;
  const router = useRouter();
  const { data } = useArea();
  const adult = data.guardian === 'not_required';
  const none = !paged && !open.length && !done.length;
  return (
    <Shell
      view="calls"
      actions={
        adult &&
        !none && (
          <Link className="btn" href={`${GROUPS}/neu`}>
            <Icon name="plus" size={18} />
            {t.create}
          </Link>
        )
      }
    >
      <FeatureOff feature="inbox" />
      <CallTabs here="groups" />
      {adult ? <p className="sub">{t.intro}</p> : <p>{calls.studio.minor}</p>}
      {none ? (
        adult && <Blank text={t.none} onClick={() => router.push(`${GROUPS}/neu`)} />
      ) : (
        <>
          {!paged && !open.length && <p className="sub">{t.noneOpen}</p>}
          <GroupLists
            open={open}
            done={done}
            paged={paged}
            older={older}
            zone={data.user.time_zone}
            path={GROUPS}
          />
        </>
      )}
    </Shell>
  );
}

/** Eine Session: hinein, bearbeiten oder absagen, dazu alle, die dabei sind. */
export function GroupDetail({ session, seats }: { session: GroupSession; seats: GroupSeat[] }) {
  const { calls, groups } = useMessages();
  const t = groups.studio;
  const locale = useLocale();
  const router = useRouter();
  const { data, say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState<'cancel' | 'delete' | null>(null);
  const zone = data.user.time_zone;
  const { status } = session;
  // Vor dem Beginn sind es alle Gebuchten, danach auch jene, die dabei waren oder ihr Geld zurückbekamen.
  const present = seats.filter((seat) => !['canceled', 'refunded'].includes(seat.status));
  const gone = seats.filter((seat) => !present.includes(seat));
  const taken = session.seats - session.seats_left;
  const planned = status === 'draft' || status === 'published';
  const [started, setStarted] = useState(false);
  useEffect(() => setStarted(Date.parse(session.starts_at) <= Date.now()), [session.starts_at]);
  const text = {
    draft: null,
    published: t.text.published,
    completed: present.length ? t.text.completed : t.text.completedEmpty,
    missed: t.text.missed,
    canceled: seats.length ? t.text.canceled : t.text.canceledEmpty,
  }[status];
  const facts: [string, string][] = [
    [calls.when, meetingTime(session.starts_at, zone, locale)],
    [calls.length, calls.duration(session.minutes)],
    [groups.seats, groups.taken(taken, session.seats)],
    ...session.prices.map((price): [string, string] => [
      calls.price,
      formatPrice(price.amount_minor, price.currency),
    ]),
  ];
  return (
    <Shell view="calls" title={session.title} back={{ href: GROUPS, label: groups.title }}>
      <div className="member">
        <div className="stack">
          <section className="panel" aria-label={calls.state}>
            <div className="inner">
              <span role="status" className="self-start">
                <GroupTag session={session} />
              </span>
              {status === 'published' && (
                <RoomLink room={session} href={`/calls/gruppe/${session.id}/raum`} zone={zone} />
              )}
              {text && <p>{text}</p>}
              <Told title={calls.note} text={session.note} />
              {session.description && <p className="broadcast-text">{session.description}</p>}
              <p className="err" role="alert">
                {error}
              </p>
              {planned && !(started && status === 'published') && (
                <div className="actions start">
                  <Link className="btn" href={`${GROUPS}/${session.id}/bearbeiten`}>
                    {t.edit}
                  </Link>
                  <button
                    type="button"
                    className="btn quiet"
                    onClick={() => setAsking(taken ? 'cancel' : 'delete')}
                  >
                    {taken ? t.cancel : t.delete}
                  </button>
                </div>
              )}
            </div>
          </section>
          {status !== 'draft' && <Guests title={t.guests} seats={present} empty={t.noGuests} zone={zone} />}
          {gone.length > 0 && <Guests title={t.gone} seats={gone} zone={zone} />}
        </div>
        <section className="panel" aria-label={calls.facts}>
          <dl className="pairs">
            {facts.map(([name, value]) => (
              <div key={value}>
                <dt>{name}</dt>
                <dd suppressHydrationWarning>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      {asking === 'cancel' && <Cancel session={session} taken={taken} onClose={() => setAsking(null)} />}
      {asking === 'delete' && (
        <Confirm
          title={t.deleteTitle}
          text={t.deleteText}
          action={t.delete}
          pending={pending !== null}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            void run('delete', async () => {
              await api('DELETE', `/group-sessions/${session.id}`);
              say(t.deleted);
              router.push(GROUPS);
              refresh();
            }).then(() => setAsking(null))
          }
        />
      )}
    </Shell>
  );
}

function Guests({
  title,
  seats,
  empty,
  zone,
}: {
  title: string;
  seats: GroupSeat[];
  empty?: string;
  zone: string;
}) {
  const { calls, groups } = useMessages();
  const t = groups.studio;
  const locale = useLocale();
  const id = useId();
  if (!seats.length) return <p className="sub">{empty}</p>;
  return (
    <section className="group" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul className="panel">
        {seats.map((seat) => (
          <li className="post-row" key={seat.id}>
            <Link className="post-open" href={`/studio/mitglieder/${seat.fan.user_id}`}>
              <span className="post-info">
                <strong>{seat.fan.display_name ?? calls.studio.unnamed}</strong>
                {seat.booked_at && (
                  <small suppressHydrationWarning>{t.booked(postDate(seat.booked_at, zone, locale))}</small>
                )}
              </span>
              {seat.joined ? (
                <span className="tag calm">{t.joined}</span>
              ) : (
                seat.status !== 'booked' &&
                seat.status !== 'completed' && <span className="tag calm">{t.seat[seat.status]}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Absage der ganzen Session mit einer Nachricht an alle. */
function Cancel({ session, taken, onClose }: { session: GroupSession; taken: number; onClose: () => void }) {
  const { calls, groups, area } = useMessages();
  const t = groups.studio;
  const { say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const [note, setNote] = useState('');
  return (
    <Dialog title={t.cancelTitle} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          void run('cancel', async () => {
            await api('POST', `/group-sessions/${session.id}/cancel`, { note: note.trim() || null });
            say(t.canceled);
            refresh();
            onClose();
          });
        }}
      >
        <p>{t.cancelText(taken)}</p>
        <div className="field">
          <label htmlFor="group-note">{calls.noteOptional}</label>
          <textarea
            id="group-note"
            rows={3}
            maxLength={500}
            value={note}
            onChange={({ target }) => setNote(target.value)}
            aria-describedby="group-note-hint"
          />
          <small id="group-note-hint">{t.cancelHint}</small>
        </div>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          <button className="btn danger" aria-disabled={pending !== null}>
            {t.cancel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
