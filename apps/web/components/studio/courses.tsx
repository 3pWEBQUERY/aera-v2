'use client';
import { useState } from 'react';
import Link from 'next/link';
import { imagePath } from '@/lib/images';
import { CatalogMore, CatalogSearch, useCatalog } from '../area/catalog';
import { useArea } from '../area/area';
import { CourseEditor } from '../area/course-editor';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { PriceLine } from '../page-parts';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';

/** Alle Kurse des Creators (K-1). */
export function Courses() {
  const messages = useMessages();
  const locale = useLocale();
  const t = messages.courses;
  const { data } = useArea();
  const list = useCatalog('/courses', { items: data.courses, next_cursor: data.coursesCursor });
  const [adding, setAdding] = useState(false);
  const add = (
    <button type="button" className="btn" onClick={() => setAdding(true)}>
      <Icon name="plus" size={18} />
      {t.studio.add}
    </button>
  );
  return (
    <Shell view="courses" actions={data.courses.length ? add : undefined}>
      <FeatureOff feature="courses" />
      <section className="panel spill" aria-label={messages.studio.courses}>
        {data.courses.length ? (
          <>
            <CatalogSearch list={list} label={messages.studio.courses} />
            <ul>
              {list.items.map((course) => (
                <li className="post-row" key={course.id}>
                  <Link className="post-open" href={`/studio/kurse/${course.id}`}>
                    <span className="art">
                      {course.cover ? (
                        <img src={imagePath(course.cover)} alt="" />
                      ) : (
                        <Icon name="education" size={22} />
                      )}
                    </span>
                    <span className="post-info">
                      <strong>{course.name}</strong>
                      <small>
                        {t.lessons(course.modules.flatMap((module) => module.lessons).length)} ·{' '}
                        {course.participants
                          ? t.studio.participants(course.participants)
                          : t.studio.noParticipants}
                      </small>
                    </span>
                  </Link>
                  <PriceLine
                    prices={course.prices}
                    currency={data.creator.default_currency}
                    t={messages}
                    locale={locale}
                  />
                  <span className={`tag ${course.status === 'published' ? 'plan' : 'warn'}`}>
                    {t.studio.status[course.status]}
                  </span>
                </li>
              ))}
            </ul>
            <CatalogMore list={list} />
          </>
        ) : (
          <div className="nothing">
            <p>{t.studio.none}</p>
            {add}
          </div>
        )}
      </section>
      {adding && <CourseEditor onClose={() => setAdding(false)} />}
    </Shell>
  );
}
