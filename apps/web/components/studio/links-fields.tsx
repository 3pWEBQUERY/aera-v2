'use client';
import { fromLocal, toLocal } from '@aera/core/time';
import { useId, useState } from 'react';
import type { ApiImage } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { PicturePicker } from './picture-picker';

/** Eingabe mit Beschriftung. Ein Fehler steht erst da, wenn jemand das Feld verlassen hat. */
export function Field({
  label,
  value = '',
  onChange,
  onDone,
  error,
  hint,
  lines,
  autoFocus,
  ...input
}: {
  label: string;
  value?: string;
  onChange: (value: string) => void;
  /** Beim Verlassen, etwa um eine Adresse zu ergänzen. */
  onDone?: () => void;
  error?: string | false;
  hint?: string;
  /** Mehrzeilig, mit so vielen Zeilen. */
  lines?: number;
} & Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  | 'maxLength'
  | 'placeholder'
  | 'inputMode'
  | 'type'
  | 'autoFocus'
  | 'autoCapitalize'
  | 'spellCheck'
  | 'autoComplete'
>) {
  const id = useId();
  const [seen, setSeen] = useState(false);
  const problem = seen && error;
  const shared = {
    id,
    value,
    // Neue Bausteine beginnen im ersten Feld.
    autoFocus,
    'aria-invalid': Boolean(problem),
    'aria-describedby': `${id}-hint ${id}-error`,
    onChange: ({ target }: { target: { value: string } }) => onChange(target.value),
    onBlur: () => {
      setSeen(true);
      onDone?.();
    },
  };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {lines ? (
        <textarea {...shared} rows={lines} maxLength={input.maxLength} />
      ) : (
        <input {...shared} {...input} />
      )}
      {hint && (
        <p className="sub" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      <p className="err" id={`${id}-error`} role="alert">
        {problem}
      </p>
    </div>
  );
}

/** Auswahl aus wenigen kurzen Möglichkeiten nebeneinander. */
export function Choice<T extends string>({
  title,
  options,
  value,
  onChange,
  hint,
  bare,
}: {
  title: string;
  options: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
  hint?: string;
  /** Die Überschrift darüber sagt schon dasselbe. */
  bare?: boolean;
}) {
  const id = useId();
  return (
    <fieldset aria-describedby={hint && `${id}-hint`}>
      <legend className={bare ? 'vh' : undefined}>{title}</legend>
      <div className="segments">
        {(Object.entries(options) as [T, string][]).map(([key, name]) => (
          <label key={key}>
            <input type="radio" name={id} checked={key === value} onChange={() => onChange(key)} />
            {name}
          </label>
        ))}
      </div>
      {hint && (
        <p className="sub" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </fieldset>
  );
}

/** Datum und Uhrzeit in der Zeitzone des Kontos. Ohne Uhrzeit gilt der Anfang oder das Ende des Tages. */
export function Moment({
  name,
  value,
  end,
  onChange,
}: {
  name: string;
  value?: string;
  end?: boolean;
  onChange: (at: string | undefined) => void;
}) {
  const t = useMessages().linkStudio;
  const zone = useArea().data.user.time_zone;
  const id = useId();
  const [local, setLocal] = useState(() => (value ? toLocal(value, zone) : { day: '', time: '' }));
  const change = (next: { day: string; time: string }) => {
    setLocal(next);
    // Beim Tippen eines Jahres steht zuerst «0002» da.
    const { day, time } = next;
    onChange(
      day >= '2000' ? fromLocal(day, time || (end ? '23:59' : '00:00'), zone).toISOString() : undefined,
    );
  };
  return (
    <div className="plan-row" role="group" aria-label={name}>
      <div className="field">
        <label htmlFor={`${id}-day`}>
          {name} <span className="vh">{t.day}</span>
        </label>
        <input
          id={`${id}-day`}
          type="date"
          value={local.day}
          onChange={({ target }) => change({ ...local, day: target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-time`}>{t.time}</label>
        <input
          id={`${id}-time`}
          type="time"
          value={local.time}
          onChange={({ target }) => change({ ...local, time: target.value })}
        />
      </div>
      {(local.day || local.time) && (
        <button
          type="button"
          className="icon-btn"
          aria-label={t.clear(name)}
          onClick={() => {
            change({ day: '', time: '' });
            document.getElementById(`${id}-day`)?.focus();
          }}
        >
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  );
}

/** Bild eines Bausteins. Der Stand steht im Baustein, nicht in einer eigenen Anfrage. */
export function BlockPicture({
  image,
  onChange,
}: {
  image?: ApiImage | null;
  onChange: (image: ApiImage | null) => void;
}) {
  const t = useMessages().linkStudio;
  return (
    <PicturePicker
      image={image ?? null}
      className="block-picture"
      texts={{ image: t.picture, add: t.pictureAdd, change: t.pictureChange, remove: t.pictureRemove }}
      testId="link-image"
      onChange={async (id) => onChange(id ? uploaded(id) : null)}
    />
  );
}
/** Ein eben hochgeladenes Bild, wie die API es nach dem Sichern nennt. */
export const uploaded = (media_id: string): ApiImage => ({
  media_id,
  url: new URL(`/v1/images/${media_id}/display`, location.origin).href,
  width: null,
  height: null,
  alt: null,
});
