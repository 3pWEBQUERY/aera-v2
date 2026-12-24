'use client';
import { COURSE_TITLE_MAX, LESSON_KINDS, type LessonKind } from '@aera/core/courses';
import { FILE_ENDINGS, VIDEO_TYPES } from '@aera/core/uploads';
import type { Editor } from '@tiptap/core';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { duration, fileSize } from '@/lib/files';
import type { CourseLesson, MediaItem } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon, LESSON_ICONS } from '../icons';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { useArea } from './area';
import { QuizFields, quizForm, readQuiz } from './quiz-fields';
import { Confirm, Sheet } from './sheet';
import { TextEditor, TextTools } from './text-editor';

type LessonFile = Pick<MediaItem, 'id' | 'file_name' | 'size_bytes' | 'duration_ms' | 'status'>;
type Errors = { title?: string; media?: string; text?: string; quiz?: 'pass' | number };

/** Lektion eines Moduls (K-1): Video, Text, Datei oder Quiz, dazu auf Wunsch ein Text. */
export function LessonEditor({
  courseId,
  moduleId,
  lesson,
  onClose,
}: {
  courseId: string;
  moduleId: string;
  lesson?: CourseLesson;
  onClose: () => void;
}) {
  const { area, courses } = useMessages();
  const t = courses.studio;
  const locale = useLocale();
  const { say, refresh } = useArea();
  const [kind, setKind] = useState<LessonKind>(lesson?.kind ?? 'video');
  const [title, setTitle] = useState(lesson?.title ?? '');
  const [blocks, setBlocks] = useState(lesson?.blocks ?? []);
  const [media, setMedia] = useState<LessonFile | null>(lesson?.media ?? null);
  const [quiz, setQuiz] = useState(() => quizForm(lesson?.quiz));
  const [editor, setEditor] = useState<Editor | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const { run, pending, error } = useAction();
  const upload = useUpload('content');
  const input = useRef<HTMLInputElement>(null);
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
      setErrors({});
    };
  const loads = kind === 'video' || kind === 'file' ? kind : null;
  const path = `/courses/${courseId}/lessons`;

  function submit() {
    if (upload.busy) return;
    const read = kind === 'quiz' ? readQuiz(quiz) : null;
    const next: Errors = {
      ...(!title.trim() && { title: t.titleMissing }),
      ...(loads && !media && { media: t.mediaMissing[loads] }),
      ...(kind === 'text' && !blocks.length && { text: t.textMissing }),
      ...(read && 'wrong' in read && { quiz: read.wrong }),
    };
    setErrors(next);
    if (next.title) return document.getElementById('lesson-title')?.focus();
    if (next.media) return document.getElementById('lesson-add-file')?.focus();
    if (next.text) return void editor?.commands.focus();
    if (next.quiz !== undefined)
      return document.getElementById(next.quiz === 'pass' ? 'quiz-pass' : `quiz-${next.quiz}`)?.focus();
    void run('save', async () => {
      const body = {
        title: title.trim(),
        blocks,
        ...(loads && { media_id: media!.id }),
        ...(read && 'quiz' in read && { quiz: read.quiz }),
      };
      await (lesson
        ? api('PATCH', `${path}/${lesson.id}`, body)
        : api('POST', path, { ...body, module_id: moduleId, kind }));
      onClose();
      refresh();
      say(t.saved);
    });
  }
  /** Alles angekommen, der Worker prüft die Datei noch. */
  const checking = upload.busy && upload.progress === 1;
  const loading = checking ? area.editor.checkingFile : area.editor.loadingFile;

  return (
    <Sheet
      title={lesson ? t.editLesson : t.newLesson}
      dirty={dirty || upload.busy}
      onSubmit={submit}
      onClose={onClose}
      footer={
        <>
          {lesson && (
            <button type="button" className="btn quiet start" onClick={() => setAsking(true)}>
              {t.deleteLesson}
            </button>
          )}
          <p className="err" role="alert">
            {!asking && error}
          </p>
          <button className="btn primary" aria-disabled={pending !== null || upload.busy}>
            {area.save}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="lesson-title">{t.lessonTitle}</label>
        <input
          id="lesson-title"
          maxLength={COURSE_TITLE_MAX}
          autoComplete="off"
          value={title}
          onChange={({ target }) => change(setTitle)(target.value)}
          aria-invalid={Boolean(errors.title)}
          aria-describedby="lesson-title-error"
        />
        <p className="err" id="lesson-title-error">
          {errors.title}
        </p>
      </div>
      {!lesson && (
        <fieldset disabled={upload.busy}>
          <legend>{t.kind}</legend>
          <div className="radios">
            {LESSON_KINDS.map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="lesson-kind"
                  checked={kind === value}
                  onChange={() => {
                    // Ein Video taugt nicht als Datei zum Herunterladen und umgekehrt.
                    setMedia(null);
                    change(setKind)(value);
                  }}
                />
                {courses.kinds[value]}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {loads && (
        <fieldset aria-describedby="lesson-file-error">
          <legend>{t[loads]}</legend>
          {loads === 'file' && !media && <p className="sub">{t.fileHint}</p>}
          {media && (
            <ul className="attachments">
              <li>
                <span className="file-mark">
                  <Icon name={LESSON_ICONS[loads]} />
                </span>
                <span className="field">
                  <strong>{media.file_name}</strong>
                  <small className="sub">
                    {media.duration_ms ? `${duration(media.duration_ms)} · ` : ''}
                    {fileSize(media.size_bytes, locale)}
                  </small>
                  {media.status === 'processing' && <small className="sub">{t.willConvert}</small>}
                  {media.status === 'failed' && <small className="err">{area.editor.convertFailed}</small>}
                </span>
              </li>
            </ul>
          )}
          {upload.busy ? (
            <div className="loading">
              <progress aria-label={loading} value={checking ? undefined : upload.progress} />
              {!checking && <span className="sub">{Math.round(upload.progress * 100)} %</span>}
              <button type="button" className="btn small" onClick={upload.cancel}>
                {area.editor.stopUpload}
              </button>
            </div>
          ) : (
            <button
              type="button"
              id="lesson-add-file"
              className="btn small self-start"
              onClick={() => input.current?.click()}
            >
              <Icon name="upload" size={16} />
              {(media ? t.swap : t.pick)[loads]}
            </button>
          )}
          <p className="err" id="lesson-file-error" role="alert">
            {errors.media ?? upload.error}
          </p>
          <input
            ref={input}
            type="file"
            hidden
            accept={
              loads === 'video'
                ? [...VIDEO_TYPES, '.mkv'].join(',')
                : FILE_ENDINGS.map((ending) => `.${ending}`).join(',')
            }
            data-testid="lesson-file"
            onChange={async ({ target }) => {
              const file = target.files?.[0];
              target.value = '';
              if (!file || !upload.valid(file, loads)) return;
              setErrors({});
              const added = await upload.upload(file, loads);
              if (!added) return;
              change(setMedia)({
                id: added.id,
                file_name: file.name,
                size_bytes: file.size,
                duration_ms: added.duration_ms,
                status: added.status,
              });
              // Ohne eigenen Titel heisst die Lektion wie die Datei.
              setTitle((old) => old || file.name.replace(/\.[^.]+$/, '').slice(0, COURSE_TITLE_MAX));
            }}
          />
        </fieldset>
      )}
      {kind === 'quiz' && (
        <section aria-label={t.questions}>
          <QuizFields value={quiz} wrong={errors.quiz ?? null} onChange={change(setQuiz)} />
        </section>
      )}
      <section className="lesson-text" aria-labelledby="lesson-text-title">
        <h3 id="lesson-text-title">{kind === 'text' ? t.text : t.textExtra}</h3>
        <div className="write-text">
          <TextTools editor={editor} />
          <p className="err" id="lesson-text-error">
            {errors.text}
          </p>
          <TextEditor
            id="lesson-text"
            label={kind === 'text' ? t.text : t.textExtra}
            hint={kind === 'text' ? t.textHint : t.extraHint}
            value={blocks}
            invalid={Boolean(errors.text)}
            describedBy="lesson-text-error"
            onReady={setEditor}
            onFocus={() => {}}
            onChange={change(setBlocks)}
          />
        </div>
      </section>
      {asking && lesson && (
        <Confirm
          title={t.deleteModuleTitle(lesson.title)}
          text={error || t.deleteLessonText}
          action={t.deleteLesson}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            run('delete', async () => {
              await api('DELETE', `${path}/${lesson.id}`);
              onClose();
              refresh();
              say(t.lessonDeleted);
            })
          }
        />
      )}
    </Sheet>
  );
}
