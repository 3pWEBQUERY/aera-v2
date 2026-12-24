'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useArea } from './area';

/** Editor über die ganze Fläche. Fragt nach, bevor ungespeicherte Änderungen verloren gehen. */
export function Sheet({
  title,
  dirty,
  onSubmit,
  side,
  footer,
  children,
}: {
  title: string;
  dirty: boolean;
  onSubmit: () => void;
  side?: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useMessages().area;
  const { close } = useArea();
  const [asking, setAsking] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Mit Tastatur gleich losschreiben. Auf dem Handy würde sonst die Bildschirmtastatur aufspringen.
    if (matchMedia('(hover: hover)').matches) dialog?.querySelector('input')?.focus();
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);
  const leave = () => (dirty ? setAsking(true) : close());
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (event.target === event.currentTarget) leave();
      }}
      onClose={(event) => {
        // Beim zweiten Escape oder der Zurück-Geste schliesst der Browser, ohne vorher zu fragen.
        if (event.target !== event.currentTarget) return;
        if (dirty) event.currentTarget.showModal();
        leave();
      }}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" aria-label={t.close} onClick={leave}>
            <Icon name="close" />
          </button>
        </header>
        <div className={side ? 'sheet-body split' : 'sheet-body'}>
          <div className="stack wide">{children}</div>
          {side && <aside className="stack wide">{side}</aside>}
        </div>
        <footer>{footer}</footer>
      </form>
      {asking && (
        <Dialog title={t.editor.discardTitle} onClose={() => setAsking(false)}>
          <p>{t.editor.discardText}</p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setAsking(false)}>
              {t.editor.keep}
            </button>
            <button type="button" className="btn danger" onClick={close}>
              {t.editor.discard}
            </button>
          </div>
        </Dialog>
      )}
    </dialog>
  );
}

/** Rückfrage vor einem Schritt, der sich nicht zurücknehmen lässt. */
export function Confirm({
  title,
  text,
  action,
  tone = 'danger',
  pending,
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  action: string;
  tone?: 'danger' | 'primary';
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useMessages().area;
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{text}</p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {t.cancel}
        </button>
        <button type="button" className={`btn ${tone}`} aria-disabled={pending} onClick={onConfirm}>
          {action}
        </button>
      </div>
    </Dialog>
  );
}
