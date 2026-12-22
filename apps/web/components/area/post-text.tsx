'use client';
import { POST_TEXT_MAX } from '@aera/core/page';
import { useRef, useState } from 'react';
import { useMessages } from '../i18n';
import { Icon } from '../icons';

const idOf = (i: number) => (i ? `post-text-${i}` : 'post-text');

/** Text mit Paywall-Marken (V-3). Jede Marke teilt ihn: abwechselnd frei lesbar und gesperrt. */
export function PostText({
  parts,
  closed,
  error,
  onChange,
}: {
  parts: string[];
  /** Nicht für alle: Erst dann wirken die Marken. */
  closed: boolean;
  error?: string;
  onChange: (parts: string[]) => void;
}) {
  const e = useMessages().area.editor;
  /** Wo zuletzt geschrieben wurde. Dort entsteht die neue Marke. */
  const last = useRef<HTMLTextAreaElement>(null);
  const [active, setActive] = useState(parts.length - 1);
  const inLocked = Math.min(active, parts.length - 1) % 2 === 1;
  const focus = (i: number) => setTimeout(() => document.getElementById(idOf(i))?.focus());
  const used = parts.reduce((sum, part) => sum + part.length, 0);

  function split() {
    const field = last.current?.isConnected ? last.current : null;
    const part = field ? Number(field.dataset.part) : parts.length - 1;
    const at = field?.selectionStart ?? Infinity;
    const text = parts[part] ?? '';
    onChange([
      ...parts.slice(0, part),
      text.slice(0, at).trimEnd(),
      text.slice(at).trimStart(),
      ...parts.slice(part + 1),
    ]);
    focus(part + 1);
  }
  /** Ohne die Marke gehört der Teil danach zum Teil davor, und mit ihm der nächste derselben Art. */
  function merge(i: number) {
    const joined = [parts[i - 1], parts[i], parts[i + 1]].filter((part) => part?.trim()).join('\n\n');
    onChange([...parts.slice(0, i - 1), joined, ...parts.slice(i + 2)]);
    focus(i - 1);
  }
  return (
    <div className="write-text">
      <p className="err" id="post-text-error">
        {error}
      </p>
      {parts.map((part, i) => {
        const locked = i % 2 === 1;
        return (
          <div key={i} className={closed && locked ? 'part shut' : 'part'}>
            {i > 0 && (
              <div className="mark">
                <Icon name={locked ? 'lock' : 'eye'} size={15} />
                <span>{locked ? e.lockedFrom : e.freeFrom}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={locked ? e.removeLock : e.removeFree}
                  onClick={() => merge(i)}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            )}
            <textarea
              id={idOf(i)}
              aria-label={i ? (locked ? e.lockedText : e.freeText) : e.text}
              placeholder={i ? undefined : e.textHint}
              maxLength={POST_TEXT_MAX - used + part.length}
              value={part}
              onChange={({ target }) => onChange(parts.map((old, k) => (k === i ? target.value : old)))}
              data-part={i}
              onFocus={({ currentTarget }) => {
                last.current = currentTarget;
                setActive(i);
              }}
              aria-invalid={Boolean(error)}
              aria-describedby="post-text-error"
            />
          </div>
        );
      })}
      {closed && (
        <div className="mark-add">
          <button type="button" className="btn small" onClick={split}>
            <Icon name={inLocked ? 'eye' : 'lock'} size={15} />
            {inLocked ? e.addFree : e.addMark}
          </button>
          <p className="sub">{parts.length === 1 ? e.markHint : ''}</p>
        </div>
      )}
      {!closed && parts.length > 1 && <p className="sub">{e.marksIdle}</p>}
    </div>
  );
}
