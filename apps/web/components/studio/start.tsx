'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { AreaData } from '@/lib/area';
import { may } from '@/lib/team';
import { OVERVIEW_DAYS } from '@/lib/stats';
import type { PostDraft, StudioActivity, StudioOverview } from '@/lib/types';
import { useArea } from '../area/area';
import { FirstSale } from '../area/first-sale';
import { Checklist, OverviewUnavailable, TaskRows } from '../area/progress';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { ActivityRows } from './activity';
import { Trends, type DayPost } from './overview';
import { PostMenu, PostTag, Thumb, usePostTime } from './post-parts';
import { Shell } from './shell';

const TABS = ['published', 'scheduled', 'draft'] as const;
const SHOWN = 4;

/** Startseite des Studios (ST-2). Vor dem Veröffentlichen steht hier der Weg zum Livegang. */
export function Start({
  scheduled,
  overview,
  activity,
  activityMissing,
  posts: published,
}: {
  scheduled: PostDraft[];
  /** Nur bei veröffentlichter Seite. */
  overview: StudioOverview | null;
  activity: StudioActivity[] | null;
  activityMissing: boolean;
  /** Was im gezeigten Zeitraum erschienen ist. */
  posts: DayPost[];
}) {
  const {
    studio: t,
    area: { pilot },
  } = useMessages();
  const { data } = useArea();
  const { home, creator, features, user } = data;
  const posts = may(user, 'editorial') && features.some((f) => f.key === 'posts' && f.enabled);
  return (
    <Shell
      view="start"
      beside={
        overview && (
          <nav className="segments period" aria-label={t.board.period}>
            {OVERVIEW_DAYS.map((n, i) => (
              <Link
                key={n}
                href={i ? `/studio?tage=${n}` : '/studio'}
                scroll={false}
                aria-current={n === overview.days ? 'page' : undefined}
              >
                {t.board.days(n)}
              </Link>
            ))}
          </nav>
        )
      }
      actions={
        <>
          {!user.team && (
            <Link href="/studio/assistent" className="btn quiet">
              <Icon name="star" size={16} />
              {t.assistant}
            </Link>
          )}
          {creator.status === 'published' && (
            <a className="btn quiet" href={creator.url}>
              {t.openPage}
              <Icon name="external" size={16} />
            </a>
          )}
        </>
      }
    >
      {home?.first_sale && <FirstSale />}
      {(activityMissing || (creator.status === 'published' && (!home || !overview))) && (
        <OverviewUnavailable />
      )}
      {home && overview ? (
        <div className="panel overview">
          <Trends overview={overview} posts={posts ? published : null} />
          <Pulse home={home} activity={activity} next={posts ? (scheduled[0] ?? null) : undefined} />
        </div>
      ) : home ? (
        <TaskRows home={home} />
      ) : creator.status === 'published' ? null : user.team ? (
        <p className="panel nothing">{t.teamDraft}</p>
      ) : (
        <Checklist />
      )}
      {creator.pilot_available && !user.team && (
        <section className="panel" aria-labelledby="pilot-title">
          <div className="inner between">
            <div>
              <h2 id="pilot-title">{pilot.title}</h2>
              <p className="sub">{pilot.invitation}</p>
            </div>
            <Link className="btn small" href="/studio/pilot">
              {pilot.manage}
            </Link>
          </div>
        </section>
      )}
      {posts && <Recent scheduled={scheduled} />}
    </Shell>
  );
}

/** Rechts neben dem Diagramm: was Fans zuletzt taten, was ansteht und was als Nächstes erscheint. */
function Pulse({
  home,
  activity,
  next,
}: {
  home: NonNullable<AreaData['home']>;
  /** Null, wenn die Rolle im Team nichts davon sehen darf. */
  activity: StudioActivity[] | null;
  next?: PostDraft | null;
}) {
  const { area, studio: t } = useMessages();
  const { open } = useArea();
  const time = usePostTime();
  const [chosen, setChosen] = useState<'activity' | 'tasks'>('activity');
  const tab = activity ? chosen : 'tasks';
  const { length } = home.tasks;
  return (
    <section className="pulse" aria-label={t.board.side}>
      <div className="pulse-top">
        <div role="group" aria-label={t.board.side}>
          {activity && (
            <button type="button" aria-pressed={tab === 'activity'} onClick={() => setChosen('activity')}>
              {t.board.activity}
            </button>
          )}
          <button type="button" aria-pressed={tab === 'tasks'} onClick={() => setChosen('tasks')}>
            {t.board.tasks}
            {length > 0 && <span className="count">{length}</span>}
          </button>
        </div>
        {tab === 'activity' && (
          <Link
            className="icon-btn"
            href="/studio/aktivitaet"
            aria-label={t.board.allActivity}
            title={t.board.allActivity}
          >
            <Icon name="forth" size={19} />
          </Link>
        )}
      </div>
      <div className="pulse-body">
        {tab === 'activity' ? <ActivityRows items={activity!} /> : <TaskRows home={home} />}
      </div>
      {next !== undefined && (
        <div className="next">
          <div className="between">
            <h2>{t.next}</h2>
            <Link className="next-all" href="/studio/kalender">
              <Icon name="calendar" size={17} />
              {t.calendar}
            </Link>
          </div>
          {next ? (
            <button
              type="button"
              className="post-open"
              onClick={() => open({ kind: 'post', id: next.id, post: next })}
            >
              <Thumb post={next} />
              <span className="post-info">
                <strong>{next.title || area.untitled}</strong>
                <small>
                  {time(next)} · {t.type[next.type]}
                </small>
              </span>
              <Icon name="right" size={16} />
            </button>
          ) : (
            <div className="between">
              <p className="sub">{t.nextNone}</p>
              <button type="button" className="btn small" onClick={() => open({ kind: 'post' })}>
                <Icon name="plus" size={16} />
                {t.plan}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Recent({ scheduled }: { scheduled: PostDraft[] }) {
  const { area, studio: t } = useMessages();
  const { data, open } = useArea();
  const time = usePostTime();
  const [tab, setTab] = useState<(typeof TABS)[number]>('published');
  const lists = {
    published: data.posts
      .filter((p) => p.status === 'published')
      .sort((a, b) => b.published_at!.localeCompare(a.published_at!)),
    scheduled,
    draft: data.posts.filter((p) => p.status === 'draft'),
  };
  const list = lists[tab].slice(0, SHOWN);
  return (
    <section aria-labelledby="recent-title">
      <div className="gallery-head">
        <h2 id="recent-title">{t.posts}</h2>
        <div className="segments" role="group" aria-label={t.filter}>
          {TABS.map((key) => (
            <button key={key} type="button" aria-pressed={key === tab} onClick={() => setTab(key)}>
              {t.status[key]}
            </button>
          ))}
        </div>
        <Link className="btn quiet" href={`/studio/beitraege?status=${tab}`}>
          {t.all}
        </Link>
      </div>
      {list.length ? (
        <ul className="gallery">
          {list.map((post) => (
            <li key={post.id}>
              <button
                type="button"
                className="post"
                onClick={() => open({ kind: 'post', id: post.id, post })}
              >
                <Thumb post={post} />
                <strong>{post.title || area.untitled}</strong>
                <small>
                  {t.type[post.type]} · {time(post) || <PostTag status={post.status} />}
                </small>
              </button>
              <PostMenu post={post} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="panel nothing">{t.none[tab]}</p>
      )}
    </section>
  );
}
