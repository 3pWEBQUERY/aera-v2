'use client';
import type { TextBlock } from '@aera/core/rich-text';
import { useId, useState } from 'react';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { ForumText } from './text';

/** Eingabe für eine Antwort oder eine Änderung daran. */
export function ForumComposer({
  label,
  action,
  forumId,
  initial = [],
  needsName = false,
  autoFocus = false,
  keep = false,
  children,
  onSend,
  onCancel,
}: {
  label: string;
  action: string;
  forumId: string;
  initial?: TextBlock[];
  needsName?: boolean;
  autoFocus?: boolean;
  /** Der Text bleibt nach dem Senden stehen, weil zuerst die Kasse kommt. */
  keep?: boolean;
  /** Weitere Angaben unter dem Text. */
  children?: React.ReactNode;
  onSend: (blocks: TextBlock[], name?: string) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const t = useMessages();
  const id = useId();
  const [blocks, setBlocks] = useState(initial);
  const [name, setName] = useState('');
  const [missing, setMissing] = useState<'text' | 'name' | null>(null);
  /** Nach dem Senden beginnt ein leeres Feld. */
  const [round, setRound] = useState(0);
  const { run, pending, error } = useAction();
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        const gap = !blocks.length ? 'text' : needsName && !name.trim() ? 'name' : null;
        setMissing(gap);
        if (gap) return document.getElementById(gap === 'text' ? id : `${id}-name`)?.focus();
        void run('send', async () => {
          await onSend(blocks, needsName ? name.trim() : undefined);
          if (keep) return;
          setBlocks([]);
          setRound((n) => n + 1);
        });
      }}
    >
      <ForumText
        key={round}
        id={id}
        label={label}
        hint={label}
        value={round ? [] : initial}
        forumId={forumId}
        invalid={missing === 'text'}
        describedBy={`${id}-fehler`}
        autoFocus={autoFocus}
        onChange={setBlocks}
      />
      {needsName && (
        <div className="field">
          <label htmlFor={`${id}-name`}>{t.comments.name}</label>
          <input
            id={`${id}-name`}
            autoComplete="nickname"
            maxLength={80}
            value={name}
            aria-invalid={missing === 'name'}
            aria-describedby={`${id}-hinweis ${id}-fehler`}
            onChange={({ target }) => setName(target.value)}
          />
          <small id={`${id}-hinweis`}>{t.comments.nameHint}</small>
        </div>
      )}
      {children}
      <p className="err" role="alert" id={`${id}-fehler`}>
        {missing === 'text' ? t.comments.missing : missing === 'name' ? t.comments.nameMissing : error}
      </p>
      <div className="actions">
        {onCancel && (
          <button type="button" className="btn small quiet" onClick={onCancel}>
            {t.comments.cancel}
          </button>
        )}
        <button className="bbtn" aria-disabled={pending !== null}>
          {action}
        </button>
      </div>
    </form>
  );
}
