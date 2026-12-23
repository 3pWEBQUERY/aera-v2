'use client';
import type { TextBlock } from '@aera/core/rich-text';
import type { Editor } from '@tiptap/core';
import { useRef, useState } from 'react';
import { fromDoc } from '@/lib/rich-text';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { TextEditor, TextTools } from './text-editor';

const idOf = (i: number) => (i ? `post-text-${i}` : 'post-text');

/** Text mit Paywall-Marken (V-3). Jede Marke teilt ihn: abwechselnd frei lesbar und gesperrt. */
export function PostText({
  parts,
  closed,
  error,
  onChange,
}: {
  parts: TextBlock[][];
  /** Nicht für alle: Erst dann wirken die Marken. */
  closed: boolean;
  error?: string;
  onChange: (parts: TextBlock[][]) => void;
}) {
  const e = useMessages().area.editor;
  const [editors, setEditors] = useState<Record<number, Editor>>({});
  /** Wo zuletzt geschrieben wurde. Dort entsteht die neue Marke, und dort wirken die Schaltflächen. */
  const [active, setActive] = useState(parts.length - 1);
  const written = useRef(false);
  /** Setzen und Entfernen einer Marke verteilt den Text neu auf frische Felder. */
  const [round, setRound] = useState(0);
  const focus = useRef<number>(null);
  const editor = editors[active] ?? null;
  const inLocked = active % 2 === 1;

  function spread(next: TextBlock[][], target: number) {
    focus.current = target;
    written.current = false;
    setEditors({});
    setActive(target);
    setRound(round + 1);
    onChange(next);
  }
  function split() {
    if (!editor) return;
    const { doc, selection } = editor.state;
    const at = written.current ? selection.from : doc.content.size;
    const [before, after] = [doc.cut(0, at), doc.cut(at)].map((part) => fromDoc(part.toJSON()));
    spread([...parts.slice(0, active), before!, after!, ...parts.slice(active + 1)], active + 1);
  }
  /** Ohne die Marke gehört der Teil danach zum Teil davor, und mit ihm der nächste derselben Art. */
  const merge = (i: number) =>
    spread([...parts.slice(0, i - 1), parts.slice(i - 1, i + 2).flat(), ...parts.slice(i + 2)], i - 1);

  return (
    <div className="write-text">
      <TextTools editor={editor} />
      <p className="err" id="post-text-error">
        {error}
      </p>
      {parts.map((part, i) => {
        const locked = i % 2 === 1;
        return (
          <div key={`${round}-${i}`} className={closed && locked ? 'part shut' : 'part'}>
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
            <TextEditor
              id={idOf(i)}
              label={i ? (locked ? e.lockedText : e.freeText) : e.text}
              hint={i ? undefined : e.textHint}
              value={part}
              invalid={Boolean(error)}
              describedBy="post-text-error"
              onReady={(created) => {
                setEditors((old) => ({ ...old, [i]: created }));
                if (focus.current !== i) return;
                focus.current = null;
                created.commands.focus('start');
              }}
              onFocus={() => {
                written.current = true;
                setActive(i);
              }}
              onChange={(value) => onChange(parts.map((old, k) => (k === i ? value : old)))}
            />
          </div>
        );
      })}
      {closed && (
        <div className="mark-add">
          <button
            type="button"
            className="btn small"
            onMouseDown={(event) => event.preventDefault()}
            onClick={split}
          >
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
