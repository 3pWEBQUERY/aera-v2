'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { CommunityAuthor, Forum, ForumFlair } from '@/lib/community';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';

export const hasMemberFlairs = (forum: Forum) => forum.flairs.some(({ kind }) => kind === 'member');

/** Auswahl des Kennzeichens. Ohne Kennzeichen dieser Art im Forum fehlt sie. */
export function FlairField({
  forum,
  kind = 'thread',
  value,
  onChange,
}: {
  forum: Forum;
  kind?: ForumFlair['kind'];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const f = useMessages().forum;
  const flairs = forum.flairs.filter((flair) => flair.kind === kind);
  return (
    flairs.length > 0 && (
      <div className="field">
        <label htmlFor={`${kind}-flair`}>{f.flair}</label>
        <select
          id={`${kind}-flair`}
          value={value ?? ''}
          onChange={({ target }) => onChange(target.value || null)}
        >
          <option value="">{f.flairNone}</option>
          {flairs.map((flair) => (
            <option key={flair.id} value={flair.id}>
              {flair.label}
            </option>
          ))}
        </select>
      </div>
    )
  );
}

/** Die Moderation gibt einer Person ein Kennzeichen für dieses Forum (FO-7). */
export function FlairDialog({
  forum,
  person,
  onDone,
  onClose,
}: {
  forum: Forum;
  person: CommunityAuthor;
  onDone: (flair: CommunityAuthor['flair']) => void;
  onClose: () => void;
}) {
  const t = useMessages();
  const [id, setId] = useState(person.flair?.id ?? null);
  const { run, pending, error } = useAction();
  return (
    <Dialog title={t.forum.memberFlairTitle(person.name || t.comments.unnamed)} onClose={onClose}>
      <FlairField forum={forum} kind="member" value={id} onChange={setId} />
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {t.area.cancel}
        </button>
        <button
          type="button"
          className="btn primary"
          aria-disabled={pending !== null}
          onClick={() =>
            run('flair', async () => {
              await api('PUT', `/forums/${forum.id}/members/${person.user_id}/flair`, { flair_id: id });
              onDone(forum.flairs.find((flair) => flair.id === id) ?? null);
              onClose();
            })
          }
        >
          {t.comments.save}
        </button>
      </div>
    </Dialog>
  );
}
