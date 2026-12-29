'use client';
import { useState } from 'react';
import type { createSaver, Recovery, SaveStatus } from '@/lib/autosave';
import { Dialog } from './dialog';
import { useMessages } from './i18n';

export function SaveRecovery({
  saver,
  status,
  recovery,
}: {
  saver: Pick<ReturnType<typeof createSaver>, 'settle' | 'discard' | 'draft'>;
  status: SaveStatus;
  recovery: Recovery;
}) {
  const area = useMessages().area;
  const t = area.recovery;
  const [failed, setFailed] = useState(false);
  const [closed, setClosed] = useState(false);
  if (status === 'saved') return null;
  if (!recovery || closed) {
    if (status !== 'error') return null;
    return (
      <button
        type="button"
        className="btn small"
        onClick={() => (recovery ? setClosed(false) : void saver.settle().catch(() => {}))}
      >
        {recovery ? t.local : t.retry}
      </button>
    );
  }
  const conflict = recovery === 'conflict';
  const busy = status === 'saving';
  return (
    <Dialog
      title={conflict ? t.conflictTitle : t.restoreTitle}
      onClose={() => {
        if (!busy) setClosed(true);
      }}
    >
      <p>{conflict ? t.conflictText : t.restoreText}</p>
      {failed && !conflict && (
        <p className="err" role="alert">
          {area.unsaved}
        </p>
      )}
      <div className="actions">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            saver.discard();
            if (conflict) location.reload();
          }}
        >
          {area.editor.discard}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const url = URL.createObjectURL(
              new Blob([JSON.stringify(saver.draft()?.value, null, 2)], { type: 'application/json' }),
            );
            const file = document.createElement('a');
            file.href = url;
            file.download = t.filename;
            file.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          {t.download}
        </button>
        {!conflict && (
          <button
            className="btn primary"
            type="button"
            disabled={busy}
            onClick={async () => {
              setFailed(false);
              try {
                await saver.settle(true);
                // Die API validiert den Entwurf. Der Editor liest nur ihre kanonische Fassung ein.
                location.reload();
              } catch {
                setFailed(true);
              }
            }}
          >
            {busy ? area.saving : failed ? t.retry : t.restore}
          </button>
        )}
      </div>
    </Dialog>
  );
}
