'use client';
import { useEffect, useId, useRef } from 'react';

/** Nativer Dialog: hält den Fokus, schliesst mit Escape und gibt den Fokus danach zurück. */
export function Dialog({
  title,
  onClose,
  className,
  style,
  children,
}: {
  title: string;
  onClose: () => void;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={className}
      style={style}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        // Beim erneuten Mount in Strict Mode kommt das erste close erst nach dem zweiten showModal.
        if (!event.currentTarget.open) onClose();
      }}
    >
      <div className="stack">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
