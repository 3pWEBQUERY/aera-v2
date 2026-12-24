'use client';
import { HOLDER_NAME_MAX } from '@aera/core/courses';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { duration } from '@/lib/files';
import { postDate, postTime } from '@/lib/post-time';
import type { LearningCourse, LearningLesson, QuizResult } from '@/lib/types';
import { useLocale, useMessages } from './i18n';
import { Icon, LESSON_ICONS } from './icons';
import { FileDownload } from './post-media';
import { RichText } from './rich-text';
import { useAction } from './use-action';
import { VideoPlayer } from './video-player';

/** Lernansicht eines Kurses: eine Lektion, der Inhalt daneben und der eigene Fortschritt (K-2). */
export function Learning({
  course: initial,
  lesson,
  zone,
  name,
}: {
  course: LearningCourse;
  /** Null, solange noch kein Modul offen ist. */
  lesson: LearningLesson | null;
  zone: string;
  /** Vorschlag für das Zertifikat. */
  name: string;
}) {
  const t = useMessages().courses.learn;
  const locale = useLocale();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [course, setCourse] = useState(initial);
  const path = `/library/courses/${course.id}`;
  const id = lesson?.id;
  const link = (lessonId: string) => `/bibliothek/kurs/${course.id}?lektion=${lessonId}`;

  // Beim nächsten Besuch geht es bei der zuletzt geöffneten Lektion weiter.
  useEffect(() => {
    if (!id) return;
    api<LearningCourse>('PUT', `${path}/lessons/${id}/progress`, {}).then(setCourse, () => {});
  }, [path, id]);

  const open = course.modules.filter((module) => module.is_open).flatMap((module) => module.lessons);
  const at = open.findIndex((item) => item.id === id);
  const [previous, next] = [open[at - 1], at >= 0 ? open[at + 1] : undefined];
  const done = open[at]?.completed ?? false;
  const finished = course.lesson_count > 0 && course.completed_count === course.lesson_count;
  const module = course.modules.find((item) => item.id === lesson?.module_id);

  const mark = (completed: boolean, go = false) =>
    run('mark', async () => {
      const changed = await api<LearningCourse>('PUT', `${path}/lessons/${id}/progress`, { completed });
      setCourse(changed);
      if (go && next) router.push(link(next.id));
    });

  return (
    <div className="learning">
      <header className="learning-head">
        <div>
          <h1>{course.name}</h1>
          <p className="sub">{t.by(course.creator.name)}</p>
        </div>
        <div className="learning-progress">
          <span id="fortschritt">{t.done(course.completed_count, course.lesson_count)}</span>
          <progress
            aria-label={t.progress}
            aria-describedby="fortschritt"
            max={course.lesson_count || 1}
            value={course.completed_count}
          />
        </div>
      </header>

      <div className="learning-main">
        {finished && <Finished course={course} zone={zone} name={name} onIssued={setCourse} />}
        {lesson ? (
          <article className="panel" aria-labelledby="lektion">
            <div className="inner lesson">
              <div>
                <p className="sub">{module?.title}</p>
                <h2 id="lektion">{lesson.title}</h2>
              </div>
              {lesson.kind === 'video' &&
                (lesson.media?.status === 'ready' ? (
                  <VideoPlayer
                    key={lesson.id}
                    media={{ ...lesson.media, title: lesson.title, progress_ms: lesson.position_ms }}
                    artist={course.creator.name}
                    remember
                    onEnded={() => !done && void mark(true)}
                  />
                ) : (
                  <p className="notice">{lesson.media ? t.converting : t.gone}</p>
                ))}
              {lesson.kind === 'file' &&
                (lesson.media ? <FileDownload media={lesson.media} /> : <p className="notice">{t.gone}</p>)}
              <RichText blocks={lesson.blocks} />
              {lesson.quiz && (
                <Quiz
                  key={lesson.id}
                  quiz={lesson.quiz}
                  best={lesson.quiz_score}
                  path={`${path}/lessons/${lesson.id}/quiz`}
                  onPassed={() => api<LearningCourse>('GET', path).then(setCourse, () => {})}
                />
              )}
              <p className="err" role="alert">
                {error}
              </p>
              <div className="lesson-foot">
                {previous && (
                  <Link className="btn" href={link(previous.id)}>
                    <Icon name="left" size={18} />
                    {t.previous}
                  </Link>
                )}
                <span role="status" className="ok-line">
                  {done && (
                    <>
                      <Icon name="ok" size={16} /> {t.isDone}
                    </>
                  )}
                </span>
                {done && lesson.kind !== 'quiz' && (
                  <button
                    type="button"
                    className="btn quiet"
                    aria-disabled={pending !== null}
                    onClick={() => mark(false)}
                  >
                    {t.reopen}
                  </button>
                )}
                {!done && lesson.kind !== 'quiz' ? (
                  <button
                    type="button"
                    className="btn primary"
                    aria-disabled={pending !== null}
                    onClick={() => mark(true, true)}
                  >
                    {next ? t.complete : t.completeLast}
                  </button>
                ) : (
                  next && (
                    <Link className={done ? 'btn primary' : 'btn'} href={link(next.id)}>
                      {t.next}
                      <Icon name="right" size={18} />
                    </Link>
                  )
                )}
              </div>
            </div>
          </article>
        ) : (
          <p className="notice">{t.waiting}</p>
        )}
      </div>

      <nav className="panel learning-contents" aria-label={t.contents}>
        {course.modules.map((item) => (
          <section key={item.id} aria-labelledby={`modul-${item.id}`}>
            <h2 id={`modul-${item.id}`}>{item.title}</h2>
            {!item.is_open && item.opens_at && (
              <p className="sub">{t.opens(postTime(item.opens_at, zone, locale))}</p>
            )}
            <ol>
              {item.lessons.map((entry) => {
                const label = (
                  <>
                    <Icon
                      name={entry.completed ? 'ok' : item.is_open ? LESSON_ICONS[entry.kind] : 'lock'}
                      size={17}
                    />
                    <span>
                      {entry.title}
                      {entry.completed && <span className="vh">, {t.completed}</span>}
                    </span>
                    {entry.duration_ms ? <small>{duration(entry.duration_ms)}</small> : null}
                  </>
                );
                return (
                  <li key={entry.id} data-done={entry.completed || undefined}>
                    {item.is_open ? (
                      <Link href={link(entry.id)} aria-current={entry.id === id ? 'page' : undefined}>
                        {label}
                      </Link>
                    ) : (
                      <span className="shut">{label}</span>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
        {course.certificate_enabled && !finished && <p className="sub">{t.certificateLater}</p>}
      </nav>
    </div>
  );
}

/** Fragen mit Auswertung. Welche Antwort richtig wäre, sagt der Server nicht. */
function Quiz({
  quiz,
  best,
  path,
  onPassed,
}: {
  quiz: NonNullable<LearningLesson['quiz']>;
  best: number | null;
  path: string;
  onPassed: () => void;
}) {
  const t = useMessages().courses.learn;
  const [answers, setAnswers] = useState<number[][]>(() => quiz.questions.map(() => []));
  const [result, setResult] = useState<QuizResult | null>(null);
  const [incomplete, setIncomplete] = useState(false);
  const { run, pending, error } = useAction();
  const summary = useRef<HTMLParagraphElement>(null);

  function submit() {
    const open = answers.findIndex((chosen) => !chosen.length);
    setIncomplete(open >= 0);
    if (open >= 0) return document.getElementById(`frage-${open}-0`)?.focus();
    void run('quiz', async () => {
      const graded = await api<QuizResult>('POST', path, { answers });
      setResult(graded);
      if (graded.passed) onPassed();
      setTimeout(() => summary.current?.focus());
    });
  }
  return (
    <form
      className="quiz"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!result) submit();
      }}
    >
      <p className="sub">
        {t.quizLead(quiz.pass_percent)}
        {best !== null && !result && ` ${t.best(best)}.`}
      </p>
      {quiz.questions.map(({ question, multiple, answers: offered }, i) => (
        <fieldset key={i} aria-describedby={multiple ? `frage-${i}-hinweis` : undefined}>
          <legend>
            {i + 1}. {question}
          </legend>
          {multiple && (
            <p className="sub" id={`frage-${i}-hinweis`}>
              {t.several}
            </p>
          )}
          {offered.map((answer, k) => (
            <label className="check" key={k}>
              <input
                id={`frage-${i}-${k}`}
                type={multiple ? 'checkbox' : 'radio'}
                name={`frage-${i}`}
                checked={answers[i]!.includes(k)}
                disabled={result !== null}
                onChange={({ target }) => {
                  setIncomplete(false);
                  setAnswers(
                    answers.map((chosen, n) =>
                      n !== i
                        ? chosen
                        : !multiple
                          ? [k]
                          : target.checked
                            ? [...chosen, k]
                            : chosen.filter((x) => x !== k),
                    ),
                  );
                }}
              />
              <span>{answer}</span>
            </label>
          ))}
          {result && (
            <p className={result.correct[i] ? 'ok-line' : 'err'}>
              <Icon name={result.correct[i] ? 'ok' : 'close'} size={15} />{' '}
              {result.correct[i] ? t.right : t.wrong}
            </p>
          )}
        </fieldset>
      ))}
      <p className="err" role="alert">
        {incomplete ? t.unanswered : error}
      </p>
      {result ? (
        <>
          <p ref={summary} tabIndex={-1} className={result.passed ? 'notice good' : 'notice'}>
            {result.passed ? t.passed(result.score) : t.notPassed(result.score, quiz.pass_percent)}
          </p>
          <button
            type="button"
            className="btn self-start"
            onClick={() => {
              setResult(null);
              setAnswers(quiz.questions.map(() => []));
              setTimeout(() => document.getElementById('frage-0-0')?.focus());
            }}
          >
            {t.again}
          </button>
        </>
      ) : (
        <button className="btn primary self-start" aria-disabled={pending !== null}>
          {t.submit}
        </button>
      )}
    </form>
  );
}

/** Nach der letzten Lektion: Abschluss und Zertifikat. */
function Finished({
  course,
  zone,
  name,
  onIssued,
}: {
  course: LearningCourse;
  zone: string;
  name: string;
  onIssued: (course: LearningCourse) => void;
}) {
  const t = useMessages().courses.learn;
  const locale = useLocale();
  const { run, pending, error } = useAction();
  const [missing, setMissing] = useState(false);
  const path = `/library/courses/${course.id}/certificate`;
  const { certificate } = course;
  return (
    <section className="panel" aria-labelledby="abschluss">
      <div className="inner stack">
        <h2 id="abschluss">{t.finished}</h2>
        {!certificate && !course.certificate_enabled && <p>{t.finishedText}</p>}
        {certificate ? (
          <>
            <p className="sub">
              {t.issued(certificate.holder_name, postDate(certificate.issued_at, zone, locale))}
            </p>
            <a className="btn primary self-start" href={`/v1${path}`}>
              <Icon name="download" size={18} />
              {t.download}
            </a>
          </>
        ) : (
          course.certificate_enabled && (
            <form
              className="stack"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                const field = event.currentTarget.querySelector('input')!;
                const holder_name = field.value.trim();
                setMissing(!holder_name);
                if (!holder_name) return field.focus();
                void run('issue', async () =>
                  onIssued({ ...course, certificate: await api('POST', path, { holder_name }) }),
                );
              }}
            >
              <p>{t.certificateText}</p>
              <div className="field">
                <label htmlFor="zertifikat-name">{t.holder}</label>
                <input
                  id="zertifikat-name"
                  autoComplete="name"
                  maxLength={HOLDER_NAME_MAX}
                  defaultValue={name}
                  aria-invalid={missing}
                  aria-describedby="zertifikat-fehler"
                  onChange={() => setMissing(false)}
                />
                <p className="err" id="zertifikat-fehler" role="alert">
                  {missing ? t.holderMissing : error}
                </p>
              </div>
              <button className="btn primary self-start" aria-disabled={pending !== null}>
                {t.issue}
              </button>
            </form>
          )
        )}
      </div>
    </section>
  );
}
