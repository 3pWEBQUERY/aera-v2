'use client';
import { useEffect, useId, useRef, useState } from 'react';

/** Schaltfläche mit einer Liste von Aktionen. Schliesst nach der Wahl, mit Escape und beim Klick daneben. */
export function Menu({
  label,
  button,
  className,
  children,
}: {
  /** Name für Hilfsmittel, falls die Schaltfläche nur ein Bild zeigt. */
  label?: string;
  button: React.ReactNode;
  className: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div className="menu" ref={box}>
      <button
        ref={trigger}
        type="button"
        className={className}
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {button}
      </button>
      <div
        id={id}
        className="menu-list"
        hidden={!open}
        onClick={() => {
          // Dialoge geben den Fokus beim Schliessen dorthin zurück, wo er beim Öffnen war.
          trigger.current?.focus();
          setOpen(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}
