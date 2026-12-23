'use client';
import { useState } from 'react';
import { useMessages } from '../i18n';
import { Icon } from '../icons';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** Fügt getippte Schlagworte an, ohne «#», Leeres und Doppeltes. */
export const withTags = (tags: string[], text: string) =>
  text
    .split(',')
    .map((tag) => tag.trim().replace(/^#+/, '').trim())
    .reduce((all, tag) => (tag && !all.some((old) => same(old, tag)) ? [...all, tag] : all), tags);

/** Schlagworte einzeln: Enter oder Komma übernimmt das Getippte, das Feld ist frei für das nächste. */
export function TagField({
  id,
  tags,
  typed,
  known,
  error,
  onChange,
}: {
  id: string;
  tags: string[];
  /** Noch nicht übernommen. Beim Speichern zählt es mit. */
  typed: string;
  known: string[];
  error?: string;
  onChange: (tags: string[], typed: string) => void;
}) {
  const e = useMessages().area.editor;
  const [note, setNote] = useState('');
  const suggestions = known.filter((tag) => !tags.some((old) => same(old, tag))).slice(0, 6);
  const focus = () => document.getElementById(id)?.focus();
  function add(text: string, rest = '') {
    const next = withTags(tags, text);
    if (next.length > tags.length) setNote(e.tagAdded(next.slice(tags.length).join(', ')));
    onChange(next, rest);
  }
  function remove(tag: string) {
    setNote(e.tagRemoved(tag));
    onChange(
      tags.filter((old) => old !== tag),
      typed,
    );
    focus();
  }
  return (
    <div className="field">
      <label htmlFor={id}>{e.tags}</label>
      <div className="tag-box" onClick={(event) => event.target === event.currentTarget && focus()}>
        {tags.length > 0 && (
          <ul aria-label={e.tagsChosen}>
            {tags.map((tag) => (
              <li key={tag}>
                {tag}
                <button type="button" aria-label={e.removeTag(tag)} onClick={() => remove(tag)}>
                  <Icon name="close" size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          id={id}
          autoComplete="off"
          enterKeyHint="done"
          placeholder={tags.length ? e.tagsNext : e.tagsHint}
          value={typed}
          onChange={({ target: { value } }) => {
            const comma = value.lastIndexOf(',');
            if (comma < 0) onChange(tags, value);
            else add(value.slice(0, comma), value.slice(comma + 1).trimStart());
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') {
              // Enter gälte sonst dem ganzen Beitrag.
              event.preventDefault();
              add(typed);
            } else if (event.key === 'Backspace' && !typed && tags.length) remove(tags.at(-1)!);
          }}
          onBlur={() => typed.trim() && add(typed)}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-error`}
        />
      </div>
      <p className="vh" role="status">
        {note}
      </p>
      <p className="err" id={`${id}-error`}>
        {error}
      </p>
      {suggestions.length > 0 && (
        <div className="choices" role="group" aria-label={e.tagsKnown}>
          {suggestions.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => {
                add(tag, typed);
                focus();
              }}
            >
              {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
