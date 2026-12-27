'use client';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { DialogTitle } from '../brand';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { AreaContext } from './context';

/** Editor oder Auswahl über die ganze Fläche. Fragt nach, bevor ungespeicherte Änderungen verloren gehen. */
export function Sheet({
  title,
  dirty = false,
  onSubmit,
  onClose,
  side,
  footer,
  cancel = false,
  children,
}: {
  title: string;
  dirty?: boolean;
  onSubmit?: (form: HTMLFormElement) => void;
  /** Ohne Angabe schliesst sich der Editor, der über `open` aufging. */
  onClose?: () => void;
  side?: React.ReactNode;
  footer?: React.ReactNode;
  cancel?: boolean;
  children: React.ReactNode;
}) {
  const t = useMessages().area;
  const area = useContext(AreaContext);
  const close = onClose ?? area?.close;
  if (!close) throw new Error('Sheet braucht onClose oder einen AreaProvider');
  const [asking, setAsking] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  // Vor dem Entfernen schliessen, damit der Browser den Fokus zum Auslöser zurückgeben kann.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Mit Tastatur gleich losschreiben. Auf dem Handy würde sonst die Bildschirmtastatur aufspringen.
    if (matchMedia('(hover: hover)').matches) {
      (dialog?.querySelector('input') ?? dialog?.querySelector('textarea'))?.focus();
    }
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
        // Beim erneuten Öffnen in Strict Mode kann das vorherige close noch ausstehen.
        if (event.target !== event.currentTarget || event.currentTarget.open) return;
        if (dirty) event.currentTarget.showModal();
        leave();
      }}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          // Ein Dialog im Portal darf das darunterliegende Formular nicht mitsenden.
          event.stopPropagation();
          onSubmit?.(event.currentTarget);
        }}
      >
        <header>
          <DialogTitle id={id} title={title} />
          <button type="button" className="icon-btn" aria-label={t.close} onClick={leave}>
            <Icon name="close" />
          </button>
        </header>
        <div className={side ? 'sheet-body split' : 'sheet-body'}>
          <div className="stack wide">{children}</div>
          {side && <aside className="stack wide">{side}</aside>}
        </div>
        {footer && (
          <footer>
            {cancel && (
              <button type="button" className="btn" onClick={leave}>
                {t.cancel}
              </button>
            )}
            {footer}
          </footer>
        )}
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

/** Formular zum Anlegen oder Ändern über die ganze Fläche. Merkt sich selbst, ob etwas ausgefüllt wurde. */
export function FormSheet({
  title,
  changed = false,
  action,
  extra,
  pending,
  error,
  onChange,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  /** Änderungen, die kein Feld meldet, etwa ein entferntes Bild. */
  changed?: boolean;
  /** Text der Schaltfläche zum Sichern. */
  action: string;
  /** Weitere Schaltfläche links unten. */
  extra?: React.ReactNode;
  pending: boolean;
  error: string;
  /** Bei jeder Eingabe, etwa um eine Fehlermeldung wegzunehmen. */
  onChange?: () => void;
  onSubmit: (data: FormData) => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [touched, setTouched] = useState(false);
  return (
    <Sheet
      title={title}
      dirty={touched || changed}
      onSubmit={(form) => onSubmit(new FormData(form))}
      onClose={onClose}
      footer={
        <>
          {extra}
          <p className="err" role="alert">
            {error}
          </p>
          <button className="btn primary" aria-disabled={pending}>
            {action}
          </button>
        </>
      }
    >
      <div
        className="stack wide"
        onChange={() => {
          setTouched(true);
          onChange?.();
        }}
      >
        {children}
      </div>
    </Sheet>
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
