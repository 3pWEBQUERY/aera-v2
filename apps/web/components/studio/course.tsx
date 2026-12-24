'use client';
import { COURSE_LESSONS_MAX, COURSE_MODULES_MAX } from '@aera/core/courses';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { duration } from '@/lib/files';
import { postTime } from '@/lib/post-time';
import type { Course as CourseData, CourseLesson, CourseModule } from '@/lib/types';
import { useArea } from '../area/area';
import { CourseEditor } from '../area/course-editor';
import { LessonEditor } from '../area/lesson-editor';
import { ModuleEditor } from '../area/module-editor';
import { useLocale, useMessages } from '../i18n';
import { Icon, LESSON_ICONS } from '../icons';
import { PriceLine } from '../page-parts';
import { useAction } from '../use-action';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';

type Task =
  | { kind: 'course' }
  | { kind: 'module'; module?: CourseModule }
  | { kind: 'lesson'; moduleId: string; lesson?: CourseLesson };
/** So oft schaut die Seite nach, ob ein Video umgewandelt ist. */
const REFRESH_MS = 15_000;

/** Ein Kurs mit seinen Modulen und Lektionen (K-1, K-3). */
export function Course({ course }: { course: CourseData }) {
  const messages = useMessages();
  const locale = useLocale();
  const t = messages.courses.studio;
  const { data, say, refresh, act } = useArea();
  const [task, setTask] = useState<Task | null>(null);
  const [missing, setMissing] = useState('');
  const { run, pending, error } = useAction();
  const { modules } = course;
  const lessons = modules.flatMap((module) => module.lessons);
  const live = course.status === 'published';
  const path = `/courses/${course.id}`;
  const close = () => setTask(null);
  const names = data.tiers.filter((tier) => course.tier_ids.includes(tier.id)).map((tier) => tier.name);

  const converting = lessons.some((lesson) => lesson.media_status === 'processing');
  useEffect(() => {
    if (!converting) return;
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [converting, refresh]);

  const setStatus = (status: CourseData['status']) => api('PATCH', path, { status });
  function publish() {
    const priced = course.prices.some((price) => price.currency === data.creator.default_currency);
    const problem = !lessons.length ? t.needsLessons : !priced && !names.length ? t.needsPrice : '';
    setMissing(problem);
    if (problem) return;
    void run('publish', async () => {
      await setStatus('published');
      refresh();
      say(data.creator.status === 'published' ? t.live : t.ready);
    });
  }
  const unpublish = () =>
    run('publish', async () => {
      await setStatus('draft');
      refresh();
      say(t.hidden, () => void setStatus('published').then(refresh, () => {}));
    });
  const openLesson = (moduleId: string, id: string) =>
    run(id, async () =>
      setTask({
        kind: 'lesson',
        moduleId,
        lesson: await api<CourseLesson>('GET', `${path}/lessons/${id}`),
      }),
    );

  const order = () => modules.map(({ id, lessons }) => ({ id, lesson_ids: lessons.map(({ id }) => id) }));
  const save = (next: ReturnType<typeof order>) =>
    act(() => api('PUT', `${path}/order`, { modules: next }), t.saved);
  function moveModule(from: number, step: 1 | -1) {
    const next = order();
    next.splice(from + step, 0, ...next.splice(from, 1));
    void save(next);
  }
  /** Am Rand eines Moduls wandert die Lektion ins nächste. */
  function moveLesson(at: number, from: number, step: 1 | -1) {
    const next = order();
    const ids = next[at]!.lesson_ids;
    const moved = ids.splice(from, 1);
    const to = from + step;
    if (to >= 0 && to <= ids.length) ids.splice(to, 0, ...moved);
    else {
      const other = next[at + step]!.lesson_ids;
      other.splice(step === 1 ? 0 : other.length, 0, ...moved);
    }
    void save(next);
  }
  const arrow = (icon: 'up' | 'down', label: string, off: boolean, onClick: () => void) => (
    <button type="button" className="icon-btn" aria-label={label} disabled={off} onClick={onClick}>
      <Icon name={icon} size={18} />
    </button>
  );
  const opens = (module: CourseModule) =>
    module.release_days
      ? t.opensAfter(module.release_days)
      : module.release_at
        ? t.opensAt(postTime(module.release_at, data.user.time_zone, locale))
        : t.opensNow;

  return (
    <Shell
      view="courses"
      title={course.name}
      back={{ href: '/studio/kurse', label: t.back }}
      actions={
        <>
          {live && data.creator.status === 'published' && (
            <a className="btn" href={`${data.creator.url}/kurs/${course.slug}`}>
              <Icon name="external" size={18} />
              {t.view}
            </a>
          )}
          <button type="button" className="btn" onClick={() => setTask({ kind: 'course' })}>
            <Icon name="edit" size={18} />
            {t.edit}
          </button>
          <button
            type="button"
            className={live ? 'btn' : 'btn primary'}
            aria-disabled={pending !== null}
            onClick={live ? unpublish : publish}
          >
            {live ? t.unpublish : t.publish}
          </button>
        </>
      }
    >
      <FeatureOff feature="courses" />
      <section className="panel course-facts" aria-label={t.sale}>
        <span className={`tag ${live ? 'plan' : 'warn'}`}>{t.status[course.status]}</span>
        <PriceLine
          prices={course.prices}
          currency={data.creator.default_currency}
          t={messages}
          locale={locale}
        />
        {names.length > 0 && <span className="sub">{t.inTiers(names.join(', '))}</span>}
        <span className="sub">
          {course.participants
            ? `${t.participants(course.participants)}, ${t.completed(course.completed)}`
            : t.noParticipants}
        </span>
      </section>
      <p className="err" role="alert">
        {missing || (!task && error)}
      </p>
      {lessons.some((lesson) => lesson.media_status === 'failed') ? (
        <p className="notice">{t.failed}</p>
      ) : (
        converting && <p className="notice">{t.converting}</p>
      )}
      <div className="group">
        <h2>{t.content}</h2>
        {!modules.length && <p className="sub">{t.noModules}</p>}
        {modules.map((module, i) => (
          <section className="panel spill" key={module.id} aria-labelledby={`modul-${module.id}`}>
            <div className="topline">
              <div>
                <h3 id={`modul-${module.id}`}>{module.title}</h3>
                <p className="sub">{opens(module)}</p>
              </div>
              <div className="actions">
                {modules.length > 1 && (
                  <>
                    {arrow('up', t.up(module.title), i === 0, () => moveModule(i, -1))}
                    {arrow('down', t.down(module.title), i === modules.length - 1, () => moveModule(i, 1))}
                  </>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.editNamed(module.title)}
                  onClick={() => setTask({ kind: 'module', module })}
                >
                  <Icon name="edit" size={18} />
                </button>
              </div>
            </div>
            <ol className="lesson-list">
              {module.lessons.map((lesson, k) => (
                <li className="post-row" key={lesson.id}>
                  <button
                    type="button"
                    className="post-open"
                    aria-disabled={pending !== null}
                    onClick={() => openLesson(module.id, lesson.id)}
                  >
                    <span className="file-mark">
                      <Icon name={LESSON_ICONS[lesson.kind]} />
                    </span>
                    <span className="post-info">
                      <strong>{lesson.title}</strong>
                      <small>
                        {messages.courses.kinds[lesson.kind]}
                        {lesson.duration_ms ? ` · ${duration(lesson.duration_ms)}` : ''}
                      </small>
                    </span>
                  </button>
                  {arrow('up', t.up(lesson.title), i === 0 && k === 0, () => moveLesson(i, k, -1))}
                  {arrow(
                    'down',
                    t.down(lesson.title),
                    i === modules.length - 1 && k === module.lessons.length - 1,
                    () => moveLesson(i, k, 1),
                  )}
                </li>
              ))}
            </ol>
            <div className="lesson-add">
              {!module.lessons.length && <p className="sub">{t.emptyModule}</p>}
              {lessons.length < COURSE_LESSONS_MAX && (
                <button
                  type="button"
                  className="btn small"
                  aria-label={t.addLessonTo(module.title)}
                  onClick={() => setTask({ kind: 'lesson', moduleId: module.id })}
                >
                  <Icon name="plus" size={16} />
                  {t.addLesson}
                </button>
              )}
            </div>
          </section>
        ))}
        {modules.length < COURSE_MODULES_MAX && (
          <button type="button" className="btn self-start" onClick={() => setTask({ kind: 'module' })}>
            <Icon name="plus" size={18} />
            {t.addModule}
          </button>
        )}
      </div>
      {task?.kind === 'course' && <CourseEditor course={course} onClose={close} />}
      {task?.kind === 'module' && <ModuleEditor courseId={course.id} module={task.module} onClose={close} />}
      {task?.kind === 'lesson' && (
        <LessonEditor courseId={course.id} moduleId={task.moduleId} lesson={task.lesson} onClose={close} />
      )}
    </Shell>
  );
}
