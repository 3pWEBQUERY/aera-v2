'use client';
import { addMonths, toLocal } from '@aera/core/time';
import Link from 'next/link';
import { useState } from 'react';
import { dayName, monthName, weekdays } from '@/lib/post-time';
import type { PostDraft } from '@/lib/types';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { FeatureOff } from './feature-off';
import { PostRow } from './post-parts';
import { Shell } from './shell';

const PATH = '/studio/kalender';

/** Monat mit erschienenen und geplanten Beiträgen. Tage und Zeiten gelten in der Zeitzone des Kontos. */
export function Calendar({
  month,
  days,
  today,
  posts,
}: {
  month: string;
  days: string[];
  today: string;
  posts: PostDraft[];
}) {
  const { area, studio: t } = useMessages();
  const locale = useLocale();
  const { data, open } = useArea();
  const [chosen, setChosen] = useState(today.startsWith(month) ? today : `${month}-01`);
  const local = (post: PostDraft) => toLocal((post.published_at ?? post.publish_at)!, data.user.time_zone);
  const on = (day: string) => posts.filter((post) => local(post).day === day);
  const here = on(chosen);
  return (
    <Shell view="calendar">
      <FeatureOff feature="posts" />
      <div className="monthly">
        <section className="panel" aria-labelledby="month-title">
          <div className="topline">
            <h2 id="month-title">{monthName(month, locale)}</h2>
            <div className="month-nav">
              <Link className="btn small" href={PATH}>
                {t.thisMonth}
              </Link>
              <Link
                className="icon-btn"
                href={`${PATH}?monat=${addMonths(month, -1)}`}
                aria-label={t.monthBefore}
              >
                <Icon name="left" size={18} />
              </Link>
              <Link
                className="icon-btn"
                href={`${PATH}?monat=${addMonths(month, 1)}`}
                aria-label={t.monthAfter}
              >
                <Icon name="right" size={18} />
              </Link>
            </div>
          </div>
          <div className="days">
            {weekdays(locale).map((name) => (
              <span key={name} aria-hidden="true">
                {name}
              </span>
            ))}
            {days.map((day) => {
              const list = on(day);
              return (
                <button
                  type="button"
                  key={day}
                  className={day.startsWith(month) ? 'day' : 'day beside'}
                  aria-pressed={day === chosen}
                  aria-current={day === today ? 'date' : undefined}
                  onClick={() => setChosen(day)}
                >
                  <span className="vh">
                    {dayName(day, locale)}, {t.dayCount(list.length)}
                  </span>
                  <b aria-hidden="true">{Number(day.slice(8))}</b>
                  {list.slice(0, 2).map((post) => (
                    <em key={post.id} className={post.status === 'scheduled' ? 'plan' : ''}>
                      {local(post).time} {post.title || area.untitled}
                    </em>
                  ))}
                  {list.length > 2 && <small>+{list.length - 2}</small>}
                </button>
              );
            })}
          </div>
        </section>
        <section className="panel spill" aria-labelledby="day-title">
          <header>
            <h2 id="day-title" aria-live="polite">
              {dayName(chosen, locale)}
            </h2>
          </header>
          {here.length ? (
            <ul>
              {here.map((post) => (
                <PostRow key={post.id} post={post} />
              ))}
            </ul>
          ) : (
            <p className="nothing">{t.dayEmpty}</p>
          )}
          {chosen >= today && (
            <div className="inner">
              <button
                type="button"
                className="btn self-start"
                onClick={() => open({ kind: 'post', day: chosen })}
              >
                <Icon name="plus" size={18} />
                {t.plan}
              </button>
            </div>
          )}
        </section>
      </div>
    </Shell>
  );
}
