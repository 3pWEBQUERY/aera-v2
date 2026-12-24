'use client';
import { COURSE_TITLE_MAX, RELEASE_DAYS_MAX } from '@aera/core/courses';
import { fromLocal, toLocal } from '@aera/core/time';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { CourseModule } from '@/lib/types';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { useArea } from './area';
import { Confirm, FormSheet } from './sheet';

const RELEASES = ['now', 'days', 'date'] as const;
type Wrong = 'title' | 'days' | 'date' | null;

/** Name eines Moduls und wann es sich öffnet (K-3). */
export function ModuleEditor({
  courseId,
  module,
  onClose,
}: {
  courseId: string;
  module?: CourseModule;
  onClose: () => void;
}) {
  const { area, courses } = useMessages();
  const t = courses.studio;
  const { data, say, refresh } = useArea();
  const zone = data.user.time_zone;
  const at = module?.release_at ? toLocal(module.release_at, zone) : null;
  const [release, setRelease] = useState<(typeof RELEASES)[number]>(
    module?.release_days ? 'days' : at ? 'date' : 'now',
  );
  const [wrong, setWrong] = useState<Wrong>(null);
  const [asking, setAsking] = useState(false);
  const { run, pending, error } = useAction();
  const path = `/courses/${courseId}/modules`;

  function submit(form: FormData) {
    const title = String(form.get('title')).trim();
    const days = Number(form.get('days'));
    const [day, time] = [String(form.get('day') ?? ''), String(form.get('time') ?? '')];
    const problem: Wrong = !title
      ? 'title'
      : release === 'days' && !(Number.isInteger(days) && days >= 1 && days <= RELEASE_DAYS_MAX)
        ? 'days'
        : release === 'date' && !(day && time)
          ? 'date'
          : null;
    setWrong(problem);
    if (problem) return document.getElementById(`module-${problem}`)?.focus();
    void run('save', async () => {
      const body = {
        title,
        release_days: release === 'days' ? days : null,
        release_at: release === 'date' ? fromLocal(day, time, zone).toISOString() : null,
      };
      await (module ? api('PATCH', `${path}/${module.id}`, body) : api('POST', path, body));
      onClose();
      refresh();
      say(t.saved);
    });
  }
  return (
    <FormSheet
      title={module ? t.editModule : t.addModule}
      action={area.save}
      pending={pending !== null}
      error={asking ? '' : error}
      extra={
        module && (
          <button type="button" className="btn quiet start" onClick={() => setAsking(true)}>
            {t.deleteModule}
          </button>
        )
      }
      onChange={() => setWrong(null)}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="field">
        <label htmlFor="module-title">{t.moduleTitle}</label>
        <input
          id="module-title"
          name="title"
          maxLength={COURSE_TITLE_MAX}
          autoComplete="off"
          defaultValue={module?.title}
          aria-invalid={wrong === 'title'}
          aria-describedby="module-title-error"
        />
        <p className="err" id="module-title-error">
          {wrong === 'title' && t.titleMissing}
        </p>
      </div>
      <fieldset>
        <legend>{t.release}</legend>
        <div className="radios">
          {RELEASES.map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="release"
                value={value}
                checked={release === value}
                onChange={() => setRelease(value)}
              />
              {t.releases[value]}
            </label>
          ))}
        </div>
        {release === 'days' && (
          <div className="field">
            <label htmlFor="module-days">{t.days}</label>
            <input
              id="module-days"
              name="days"
              type="number"
              inputMode="numeric"
              min={1}
              max={RELEASE_DAYS_MAX}
              defaultValue={module?.release_days ?? 7}
              aria-invalid={wrong === 'days'}
              aria-describedby="module-days-hint module-days-error"
            />
            <p className="sub" id="module-days-hint">
              {t.daysHint}
            </p>
            <p className="err" id="module-days-error">
              {wrong === 'days' && t.daysWrong}
            </p>
          </div>
        )}
        {release === 'date' && (
          <>
            <div className="pair">
              <div className="field">
                <label htmlFor="module-date">{t.day}</label>
                <input
                  id="module-date"
                  name="day"
                  type="date"
                  defaultValue={at?.day}
                  aria-invalid={wrong === 'date'}
                  aria-describedby="module-date-error"
                />
              </div>
              <div className="field">
                <label htmlFor="module-time">{t.time}</label>
                <input
                  id="module-time"
                  name="time"
                  type="time"
                  defaultValue={at?.time ?? '08:00'}
                  aria-invalid={wrong === 'date'}
                  aria-describedby="module-date-error"
                />
              </div>
            </div>
            <p className="err" id="module-date-error">
              {wrong === 'date' && t.dateMissing}
            </p>
          </>
        )}
      </fieldset>
      {asking && module && (
        <Confirm
          title={t.deleteModuleTitle(module.title)}
          text={error || t.deleteModuleText(module.lessons.length)}
          action={t.deleteModule}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            run('delete', async () => {
              await api('DELETE', `${path}/${module.id}`);
              onClose();
              refresh();
              say(t.moduleDeleted);
            })
          }
        />
      )}
    </FormSheet>
  );
}
