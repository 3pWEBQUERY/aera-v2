'use client';
import { useMessages } from '../i18n';
import type { SaveStatus } from '../use-autosave';

/** Stand des Sicherns neben dem Titel. */
export function Saving({ status }: { status: SaveStatus }) {
  const t = useMessages().area;
  return (
    <span className={status === 'error' ? 'save-note err' : 'save-note'} role="status">
      {status === 'error' ? t.unsaved : status === 'saving' ? t.saving : t.saved}
    </span>
  );
}
