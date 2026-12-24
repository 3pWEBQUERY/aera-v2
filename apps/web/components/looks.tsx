'use client';
import { useId } from 'react';

/** Auswahl aus wenigen Möglichkeiten, jede mit einer kleinen Skizze (Klasse `mini-<wert>`). */
export function Looks<T extends string>({
  title,
  hint,
  options,
  value,
  onChange,
}: {
  title: string;
  hint: string;
  options: readonly (readonly [value: T, name: string, text?: string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <fieldset aria-describedby={`${id}-hint`}>
      <legend>{title}</legend>
      <p className="sub" id={`${id}-hint`}>
        {hint}
      </p>
      <div className={`looks ${{ 3: 'three', 5: 'five' }[options.length] ?? ''}`}>
        {options.map(([key, name, text]) => (
          <label className="look" key={key}>
            <span className={`mini mini-${key}`} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="look-name">
              <input
                type="radio"
                name={id}
                checked={value === key}
                aria-describedby={text && `${id}-${key}`}
                onChange={() => onChange(key)}
              />
              <strong>{name}</strong>
            </span>
            {text && <small id={`${id}-${key}`}>{text}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
