'use client';
import Link from 'next/link';
import { useState } from 'react';
import { formatPrice } from '@/lib/money';
import type { AreaData } from '@/lib/area';
import { may } from '@/lib/team';
import type { Money, PostDraft } from '@/lib/types';
import { useArea } from '../area/area';
import { Checklist, TaskRows } from '../area/progress';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { PostMenu, PostTag, Thumb, usePostTime } from './post-parts';
import { Shell } from './shell';

const TABS = ['published', 'scheduled', 'draft'] as const;
const SHOWN = 4;

/** Startseite des Studios (ST-2). Vor dem Veröffentlichen steht hier der Weg zum Livegang. */
export function Start({ scheduled }: { scheduled: PostDraft[] }) {
  const t = useMessages().studio;
  const { data } = useArea();
  const { home, creator, features, user } = data;
  const posts = may(user, 'editorial') && features.some((f) => f.key === 'posts' && f.enabled);
  return (
    <Shell
      view="start"
      actions={
        creator.status === 'published' && (
          <a className="btn quiet" href={creator.url}>
            {t.openPage}
            <Icon name="external" size={16} />
          </a>
        )
      }
    >
      {home ? (
        <Numbers home={home} next={posts ? (scheduled[0] ?? null) : undefined} />
      ) : user.team ? (
        <p className="panel nothing">{t.teamDraft}</p>
      ) : (
        <Checklist />
      )}
      {posts && <Recent scheduled={scheduled} />}
    </Shell>
  );
}

function Numbers({ home, next }: { home: NonNullable<AreaData['home']>; next?: PostDraft | null }) {
  const { area, studio: t } = useMessages();
  const { open, data } = useArea();
  const time = usePostTime();
  const money = (list: Money[]) => list.map((m) => formatPrice(m.amount_minor, m.currency)).join(' + ');
  const numbers: [string, string, string][] = [
    ...(may(data.user, 'finance')
      ? ([
          [t.today, money(home.revenue_today), t.beforeFees],
          [t.month, money(home.revenue_month), t.beforeFees],
        ] as [string, string, string][])
      : []),
    [t.members, String(home.new_members_month), t.inMonth],
    [t.followers, String(home.new_followers_month), t.inMonth],
  ];
  return (
    <div className="overview">
      <section className="panel" aria-labelledby="numbers-title">
        <h2 className="vh" id="numbers-title">
          {t.numbers}
        </h2>
        <dl className="figures">
          {numbers.map(([name, value, note]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                {value}
                <small>{note}</small>
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="panel" aria-labelledby="tasks-title">
        <header>
          <h2 id="tasks-title">{t.tasks}</h2>
        </header>
        <TaskRows home={home} />
        {next !== undefined && (
          <div className="next">
            <h2>{t.next}</h2>
            {next ? (
              <button
                type="button"
                className="post-open"
                onClick={() => open({ kind: 'post', id: next.id, post: next })}
              >
                <Thumb post={next} />
                <span className="post-info">
                  <strong>{next.title || area.untitled}</strong>
                  <small>{time(next)}</small>
                </span>
                <Icon name="right" size={16} />
              </button>
            ) : (
              <p className="sub">{t.nextNone}</p>
            )}
          </div>
        )}
      </section>
    </div>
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
