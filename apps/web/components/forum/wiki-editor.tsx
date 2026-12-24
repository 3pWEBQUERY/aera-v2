'use client';
import type { TextBlock } from '@aera/core/rich-text';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { Wiki } from '@/lib/community';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { ForumText } from './text';

/** Schreibt die Wiki-Seite eines Forums. Hat inzwischen jemand anderes gespeichert, geht nichts verloren (FO-19). */
export function WikiEditor({
  forumId,
  initial,
  revision,
}: {
  forumId: string;
  initial: TextBlock[];
  /** Fassung, die gerade gilt; 0, solange es keine gibt. */
  revision: number;
}) {
  const t = useMessages();
  const w = t.forum.wiki;
  const [blocks, setBlocks] = useState(initial);
  const { run, pending, error } = useAction();
  const saved = useRef(false);
  const changed = blocks !== initial;
  useEffect(() => {
    if (!changed) return;
    const ask = (event: BeforeUnloadEvent) => {
      if (!saved.current) event.preventDefault();
    };
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [changed]);
  return (
    <form
      className="stack wide"
      onSubmit={(event) => {
        event.preventDefault();
        void run('save', async () => {
          await api<Wiki>('PUT', `/forums/${forumId}/wiki`, { blocks, revision });
          saved.current = true;
          location.assign('../wiki');
        });
      }}
    >
      <div className="field">
        <span>{w.text}</span>
        <ForumText
          id="wiki-text"
          label={w.text}
          value={initial}
          forumId={forumId}
          describedBy="wiki-hint wiki-error"
          onChange={setBlocks}
        />
        <small id="wiki-hint">{w.hint}</small>
      </div>
      <p className="err" role="alert" id="wiki-error">
        {error}
      </p>
      <div className="actions">
        <a className="btn" href="../wiki">
          {t.area.cancel}
        </a>
        <button className="bbtn" aria-disabled={pending !== null}>
          {w.save}
        </button>
      </div>
    </form>
  );
}
