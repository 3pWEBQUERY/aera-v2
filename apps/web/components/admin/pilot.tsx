'use client';
import Link from 'next/link';
import { duration, elapsed, median, pilotDay, stages, type Pilot, type PilotGroup } from '@/lib/admin-pilot';
import { postDate, postTime } from '@/lib/post-time';
import type { User } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { type Candidate, Checkin, Enrolment, RemovalButton } from './pilot-actions';
import { AdminShell } from './shell';

type Props = {
  user: User;
  group: PilotGroup;
  selected?: string;
  candidate: Candidate | null;
};

export function PilotBoard({ user, group, selected, candidate }: Props) {
  const t = useMessages().admin.mentoring;
  const { items, applications, live } = group;
  const today = pilotDay(group.now);
  const full = items.length >= 10;
  const application = applications.find((a) => a.creator_id === selected);
  const focused = items.find((item) => item.creator_id === selected);
  // Fällige Termine, offene Hindernisse und noch ungeplante Kontakte zuerst.
  const rank = (item: Pilot) => {
    if (item.stopped_at) return 5;
    if (item.next_contact_on && item.next_contact_on <= today) return 1;
    if (item.blocker) return 2;
    return item.next_contact_on ? 4 : 3;
  };
  const ordered = items
    .filter((p) => p !== focused)
    .sort((a, b) => rank(a) - rank(b) || (a.next_contact_on ?? '').localeCompare(b.next_contact_on ?? ''));
  return (
    <AdminShell
      user={user}
      view="pilot"
      action={
        !full && (
          <Link className="btn" href="/admin/creator?stand=alle">
            <Icon name="plus" size={16} />
            {t.select}
          </Link>
        )
      }
    >
      {!live ? (
        <p className="notice">{t.test}</p>
      ) : (
        !group.payments_live && <p className="notice">{t.noPayments}</p>
      )}
      {candidate && (
        <Enrolment
          key={`${candidate.id}-${live}-${application?.id ?? ''}`}
          creator={candidate}
          group={group}
          today={today}
        />
      )}
      {focused && <Participant key={focused.id} item={focused} user={user} today={today} />}
      <Overview group={group} today={today} />
      {applications.length > 0 && (
        <Applications user={user} applications={applications} full={full} live={live} />
      )}
      {ordered.map((item) => (
        <Participant key={item.id} item={item} user={user} today={today} />
      ))}
    </AdminShell>
  );
}

function Overview({ group, today }: { group: PilotGroup; today: string }) {
  const t = useMessages().admin.mentoring;
  const locale = useLocale();
  const { items, summary } = group;
  const total = items.length;
  const active = items.filter((p) => !p.stopped_at);
  const targets = [
    [t.under15, { count: summary.published_under_15m, total }],
    [t.sold7, summary.sold_7d],
    [t.sold30, summary.sold_30d],
    [t.access5, summary.access_under_5s],
  ] as const;
  return (
    <section className="panel pilot" aria-labelledby="pilot-results">
      <header className="support-bar">
        <h2 id="pilot-results">
          {t.places} · {total} / 10
        </h2>
        {total > 0 && (
          <div className="tags">
            <span className="tag calm">
              {t.due} · {active.filter((p) => p.next_contact_on && p.next_contact_on <= today).length}
            </span>
            <span className="tag calm">
              {t.blocked} · {active.filter((p) => p.blocker).length}
            </span>
            <span className="tag calm">
              {t.ended} · {total - active.length}
            </span>
          </div>
        )}
      </header>
      {!total ? (
        <div className="inner">
          <p>{t.empty}</p>
        </div>
      ) : (
        <>
          <div className="inner">
            <dl className="pilot-stages">
              {stages.map((stage) => {
                const times = items.map((p) => elapsed(p, stage));
                const mid = median(times);
                const count = items.filter((p) => p[stage]).length;
                return (
                  <div key={stage}>
                    <dt>{t[stage]}</dt>
                    <dd>
                      <strong>
                        {count} / {total}
                      </strong>
                      <progress aria-label={t[stage]} value={count} max={total} />
                      <small>
                        {t.median} ·{' '}
                        {mid === null ? '–' : duration(mid, locale, stage === 'payout_received_on')}
                      </small>
                    </dd>
                  </div>
                );
              })}
            </dl>
            <p className="sub">{t.baseline}</p>
          </div>
          <div className="inner">
            <dl className="pilot-targets">
              {targets.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value.total ? `${value.count} / ${value.total}` : '–'}</dd>
                </div>
              ))}
            </dl>
            <p className="sub">{t.windows}</p>
          </div>
        </>
      )}
    </section>
  );
}

function Applications({
  user,
  applications,
  full,
  live,
}: {
  user: User;
  applications: PilotGroup['applications'];
  full: boolean;
  live: boolean;
}) {
  const t = useMessages().admin.mentoring;
  const locale = useLocale();
  return (
    <section className="panel pilot" aria-labelledby="pilot-applications">
      <header>
        <h2 id="pilot-applications">
          {t.applications} · {applications.length}
        </h2>
        {(full || live) && <p className="sub">{full ? t.errors.pilot_full : t.contactFirst}</p>}
      </header>
      <ul className="entries">
        {applications.map((entry) => (
          <li key={entry.id}>
            <div>
              <strong>
                {entry.name} · @{entry.handle}
              </strong>
              <span className="pilot-email">{entry.email}</span>
              <small>{postTime(entry.applied_at, user.time_zone, locale)}</small>
            </div>
            <div className="actions">
              <RemovalButton application={entry} />
              {!full && (
                <Link
                  className="btn small"
                  prefetch={false}
                  href={`/admin/pilot?creator=${entry.creator_id}&anmeldung=${entry.id}`}
                >
                  {t.review}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Participant({ item, user, today }: { item: Pilot; user: User; today: string }) {
  const { admin } = useMessages();
  const t = admin.mentoring;
  const locale = useLocale();
  const timestamp = (at: string) => postTime(at, user.time_zone, locale);
  const date = (day: string) => postDate(day, 'UTC', locale);
  const { next_contact_on: contact, stopped_at: stopped, checkins } = item;
  const facts = [
    [t.registered, timestamp(item.registered_at)],
    [t.created, timestamp(item.created_at)],
    [t.enrolled, timestamp(item.enrolled_at)],
    [t.visit, item.first_visit_on && date(item.first_visit_on)],
    [t.access, item.access_ms !== null && duration(item.access_ms, locale)],
    [t.expected, item.payout_expected_on && date(item.payout_expected_on)],
  ] as const;
  return (
    <article className="panel pilot" aria-labelledby={`pilot-${item.id}`}>
      <header className="support-bar">
        <h2 id={`pilot-${item.id}`}>
          <Link href={`/admin/creator/${item.creator_id}`} prefetch={false}>
            {item.name}
          </Link>{' '}
          <small>@{item.handle}</small>
        </h2>
        {stopped ? (
          <span className="tag calm">
            {t.ended} · {timestamp(stopped)}
          </span>
        ) : (
          <span className={contact && contact <= today ? 'tag warn' : 'tag calm'}>
            {contact && contact < today ? admin.overdue : t.next} · {contact ? date(contact) : t.none}
          </span>
        )}
      </header>
      <div className="inner">
        {item.blocker && !stopped && (
          <p className="notice">
            <strong>{t.blocker}</strong> · {item.blocker}
          </p>
        )}
        <dl className="pilot-stages">
          {stages.map((stage) => {
            const at = item[stage];
            const time = elapsed(item, stage);
            const day = stage === 'payout_received_on';
            return (
              <div key={stage} data-achieved={!!at}>
                <dt>
                  {at && <Icon name="ok" size={16} />}
                  {t[stage]}
                </dt>
                <dd>
                  <strong>
                    {time === null ? (at || stopped ? '–' : admin.open) : duration(time, locale, day)}
                  </strong>
                  {at && <small>{day ? date(at) : timestamp(at)}</small>}
                  {!stopped && !at && day && item.payout_expected_on && (
                    <small>
                      {t.expected} · {date(item.payout_expected_on)}
                    </small>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
        <details>
          <summary>
            {t.details} · {checkins.length}
          </summary>
          <dl className="pilot-targets">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value || '–'}</dd>
              </div>
            ))}
          </dl>
          {checkins.length > 0 && (
            <ul className="entries">
              {checkins.map((entry) => (
                <li key={entry.created_at}>
                  <div>
                    <small>{timestamp(entry.created_at)}</small>
                    <p>{entry.note}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
        <div className="actions">
          <RemovalButton item={item} />
          {!stopped && <Checkin item={item} today={today} />}
        </div>
      </div>
    </article>
  );
}
